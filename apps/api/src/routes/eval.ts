import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { hashPassword, signAuthToken } from '../lib/auth.js';
import { normalizeCityCoords } from '../lib/constants.js';
import { evalTokenSchema } from '../lib/schemas.js';
import type { UserRepository } from '../repositories/userRepo.js';

export function createEvalRouter(userRepo: UserRepository, jwtSecret: string) {
  const router = Router();

  // Required brief contract:
  // POST /api/eval/token
  // Body: { "diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500 }
  // Creates a fresh isolated user with that profile and returns { "token": "..." }
  router.post('/api/eval/token', async (req, res, next) => {
    try {
      const parsed = evalTokenSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          details: parsed.error.flatten(),
        });
        return;
      }

      const data = parsed.data;
      const coords = normalizeCityCoords(data.city);
      const uniqueId = randomUUID();
      const email = `eval-${uniqueId}@eval.twiggy.local`;
      const passwordHash = await hashPassword(randomUUID());

      const user = await userRepo.create({
        email,
        passwordHash,
        name: `Eval User (${data.diet})`,
        address: `City Center, ${data.city}`,
        city: data.city,
        lat: coords.lat,
        lng: coords.lng,
        diet: data.diet,
        allergens: data.allergens,
        defaultBudget: data.budget,
        isEvalUser: true,
      });

      const token = signAuthToken(
        { sub: user.id, email: user.email, isEvalUser: true },
        jwtSecret,
        '24h'
      );

      res.status(201).json({ token });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
