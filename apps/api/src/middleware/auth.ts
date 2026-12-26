import type { NextFunction, Request, Response } from 'express';
import type { PublicUser } from '../db/schema.js';
import { toPublicUser, verifyAuthToken } from '../lib/auth.js';
import type { UserRepository } from '../repositories/userRepo.js';

declare global {
  namespace Express {
    interface Request {
      user?: PublicUser;
    }
  }
}

export function createRequireAuth(userRepo: UserRepository, jwtSecret: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing or invalid Authorization header' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Missing bearer token' });
      return;
    }

    try {
      const payload = verifyAuthToken(token, jwtSecret);
      const user = await userRepo.findById(payload.sub);
      if (!user) {
        res.status(401).json({ error: 'User no longer exists' });
        return;
      }
      req.user = toPublicUser(user);
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}
