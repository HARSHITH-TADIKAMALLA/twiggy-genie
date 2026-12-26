import 'dotenv/config';
import { createApp } from './app.js';
import { createDb } from './db/index.js';
import {
  createDrizzleCartRepo,
  createDrizzleCatalogRepo,
  createDrizzleOrderRepo,
} from './repositories/commerceRepo.js';
import { createDrizzleUserRepo } from './repositories/userRepo.js';
import { createCommerceService } from './services/commerce.js';

const port = Number(process.env.PORT ?? 3001);
const databaseUrl = process.env.DATABASE_URL;
const jwtSecret = process.env.JWT_SECRET;

if (!databaseUrl) {
  throw new Error('DATABASE_URL environment variable is required');
}
if (!jwtSecret || jwtSecret.length < 16) {
  throw new Error('JWT_SECRET environment variable must be at least 16 characters');
}

const { pool, db } = createDb(databaseUrl);
const userRepo = createDrizzleUserRepo(db);
const commerceService = createCommerceService({
  catalogRepo: createDrizzleCatalogRepo(db),
  cartRepo: createDrizzleCartRepo(db),
  orderRepo: createDrizzleOrderRepo(db),
});

const app = createApp({ userRepo, jwtSecret, commerceService });

const server = app.listen(port, () => {
  console.log(`Twiggy Genie API listening on http://localhost:${port}`);
});

async function shutdown() {
  server.close();
  await pool.end();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
