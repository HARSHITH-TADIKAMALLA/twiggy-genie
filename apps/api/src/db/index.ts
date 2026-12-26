import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

const { Pool } = pg;

export function createPool(connectionString: string) {
  return new Pool({ connectionString });
}

export function createDb(connectionString: string) {
  const pool = createPool(connectionString);
  return { pool, db: drizzle(pool, { schema }) };
}

export type DbInstance = ReturnType<typeof createDb>['db'];
