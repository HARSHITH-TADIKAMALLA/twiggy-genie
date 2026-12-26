import { Router } from 'express';
import {
  hashPassword,
  signAuthToken,
  toPublicUser,
  verifyPassword,
} from '../lib/auth.js';
import { normalizeCityCoords } from '../lib/constants.js';
import {
  loginSchema,
  signupSchema,
  updateProfileSchema,
} from '../lib/schemas.js';
import { createRequireAuth } from '../middleware/auth.js';
import type { UserRepository } from '../repositories/userRepo.js';

export function createAuthRouter(userRepo: UserRepository, jwtSecret: string) {
  const router = Router();
  const requireAuth = createRequireAuth(userRepo, jwtSecret);

  router.post('/api/auth/signup', async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          details: parsed.error.flatten(),
        });
        return;
      }

      const data = parsed.data;
      const existing = await userRepo.findByEmail(data.email);
      if (existing) {
        res.status(409).json({ error: 'Email already registered' });
        return;
      }

      const defaultCoords = normalizeCityCoords(data.city);
      const passwordHash = await hashPassword(data.password);
      const user = await userRepo.create({
        email: data.email,
        passwordHash,
        name: data.name,
        address: data.address,
        city: data.city,
        lat: data.lat ?? defaultCoords.lat,
        lng: data.lng ?? defaultCoords.lng,
        diet: data.diet,
        allergens: data.allergens,
        defaultBudget: data.defaultBudget,
        isEvalUser: false,
      });

      const token = signAuthToken(
        { sub: user.id, email: user.email, isEvalUser: false },
        jwtSecret
      );

      res.status(201).json({ token, user: toPublicUser(user) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/auth/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          details: parsed.error.flatten(),
        });
        return;
      }

      const user = await userRepo.findByEmail(parsed.data.email);
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const valid = await verifyPassword(parsed.data.password, user.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const token = signAuthToken(
        { sub: user.id, email: user.email, isEvalUser: user.isEvalUser },
        jwtSecret
      );

      res.status(200).json({ token, user: toPublicUser(user) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/profile', requireAuth, (req, res) => {
    res.status(200).json({ user: req.user });
  });

  router.patch('/api/profile', requireAuth, async (req, res, next) => {
    try {
      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          details: parsed.error.flatten(),
        });
        return;
      }

      const updateData = { ...parsed.data };
      // Keep coordinates synced when city changes without explicit lat/lng
      if (
        updateData.city !== undefined &&
        updateData.lat === undefined &&
        updateData.lng === undefined
      ) {
        const coords = normalizeCityCoords(updateData.city);
        updateData.lat = coords.lat;
        updateData.lng = coords.lng;
      }

      const updated = await userRepo.updateProfile(req.user!.id, updateData);
      if (!updated) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      res.status(200).json({ user: toPublicUser(updated) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
