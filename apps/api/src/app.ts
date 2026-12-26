import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createMcpRouter } from './mcp/router.js';
import type { UserRepository } from './repositories/userRepo.js';
import { createAuthRouter } from './routes/auth.js';
import { createCommerceRouter } from './routes/commerce.js';
import { createEvalRouter } from './routes/eval.js';
import type { CommerceService } from './services/commerce.js';

export interface AppDependencies {
  userRepo: UserRepository;
  jwtSecret: string;
  commerceService?: CommerceService;
}

export function createApp({
  userRepo,
  jwtSecret,
  commerceService,
}: AppDependencies) {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use(createAuthRouter(userRepo, jwtSecret));
  app.use(createEvalRouter(userRepo, jwtSecret));

  if (commerceService) {
    app.use(createCommerceRouter(commerceService, userRepo, jwtSecret));
    app.use(createMcpRouter(commerceService, userRepo, jwtSecret));
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
