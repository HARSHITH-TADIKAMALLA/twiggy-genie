import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from './app.js';
import type { User } from './db/schema.js';
import { hashPassword, signAuthToken, verifyAuthToken, verifyPassword } from './lib/auth.js';
import { dishSeedSchema, restaurantSeedSchema } from './lib/schemas.js';
import type {
  CreateUserInput,
  UpdateUserProfileInput,
  UserRepository,
} from './repositories/userRepo.js';

const TEST_SECRET = 'test-jwt-secret-that-is-at-least-32-chars-long';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../data/twiggy_genie_v1');

function createInMemoryUserRepo(): UserRepository {
  const byId = new Map<string, User>();

  return {
    async findByEmail(email) {
      for (const u of byId.values()) {
        if (u.email === email) return u;
      }
      return null;
    },
    async findById(id) {
      return byId.get(id) ?? null;
    },
    async create(input: CreateUserInput) {
      const now = new Date();
      const user: User = {
        id: randomUUID(),
        ...input,
        createdAt: now,
        updatedAt: now,
      };
      byId.set(user.id, user);
      return user;
    },
    async updateProfile(id: string, input: UpdateUserProfileInput) {
      const existing = byId.get(id);
      if (!existing) return null;
      const updated: User = {
        ...existing,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.lat !== undefined ? { lat: input.lat } : {}),
        ...(input.lng !== undefined ? { lng: input.lng } : {}),
        ...(input.diet !== undefined ? { diet: input.diet } : {}),
        ...(input.allergens !== undefined ? { allergens: input.allergens } : {}),
        ...(input.defaultBudget !== undefined
          ? { defaultBudget: input.defaultBudget }
          : {}),
        updatedAt: new Date(),
      };
      byId.set(id, updated);
      return updated;
    },
  };
}

describe('Phase 1: Dataset schema validation', () => {
  it('validates all 120 real restaurants and preserves exact R001..R120 IDs', async () => {
    const raw = JSON.parse(
      await readFile(path.join(DATA_DIR, 'restaurants.json'), 'utf8')
    );
    const parsed = z.array(restaurantSeedSchema).parse(raw);

    expect(parsed).toHaveLength(120);
    expect(parsed[0].id).toBe('R001');
    expect(parsed[119].id).toBe('R120');
    expect(parsed.filter((r) => !r.is_open).length).toBe(9);
  });

  it('validates all 3,000 real dishes including spice_level 0 and D0001..D3000 IDs', async () => {
    const raw = JSON.parse(
      await readFile(path.join(DATA_DIR, 'dishes.json'), 'utf8')
    );
    const parsed = z.array(dishSeedSchema).parse(raw);

    expect(parsed).toHaveLength(3000);
    expect(parsed[0].id).toBe('D0001');
    expect(parsed[2999].id).toBe('D3000');
    expect(parsed.some((d) => d.spice_level === 0)).toBe(true);
    expect(parsed.some((d) => d.spice_level === 5)).toBe(true);
  });
});

describe('Phase 1: Auth helpers', () => {
  it('hashes and verifies passwords with bcrypt', async () => {
    const hash = await hashPassword('SuperSecret123!');
    expect(hash).not.toBe('SuperSecret123!');
    expect(await verifyPassword('SuperSecret123!', hash)).toBe(true);
    expect(await verifyPassword('WrongPassword', hash)).toBe(false);
  });

  it('signs and verifies JWT payloads and rejects tampered tokens', () => {
    const token = signAuthToken(
      { sub: 'user-1', email: 'a@b.com', isEvalUser: false },
      TEST_SECRET
    );
    const payload = verifyAuthToken(token, TEST_SECRET);
    expect(payload).toEqual({
      sub: 'user-1',
      email: 'a@b.com',
      isEvalUser: false,
    });
    expect(() => verifyAuthToken(`${token}x`, TEST_SECRET)).toThrow();
  });
});

describe('Phase 1: Auth, Profile & Eval Token API', () => {
  it('returns ok from GET /health', async () => {
    const app = createApp({
      userRepo: createInMemoryUserRepo(),
      jwtSecret: TEST_SECRET,
    });
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('signs up a user, hides passwordHash, prevents duplicate email, and logs in', async () => {
    const app = createApp({
      userRepo: createInMemoryUserRepo(),
      jwtSecret: TEST_SECRET,
    });

    const signup = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'Asha@Example.com',
        password: 'password123',
        name: 'Asha',
        address: 'Indiranagar, Bengaluru',
        city: 'Bengaluru',
        diet: 'veg',
        allergens: ['Peanut', 'peanut', ' Dairy '],
        defaultBudget: 400,
      });

    expect(signup.status).toBe(201);
    expect(signup.body.token).toBeTypeOf('string');
    expect(signup.body.user.email).toBe('asha@example.com');
    expect(signup.body.user.allergens).toEqual(['peanut', 'dairy']);
    expect(signup.body.user.passwordHash).toBeUndefined();

    const dup = await request(app).post('/api/auth/signup').send({
      email: 'asha@example.com',
      password: 'password123',
      name: 'Asha 2',
    });
    expect(dup.status).toBe(409);

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'asha@example.com',
      password: 'wrong',
    });
    expect(badLogin.status).toBe(401);

    const okLogin = await request(app).post('/api/auth/login').send({
      email: 'asha@example.com',
      password: 'password123',
    });
    expect(okLogin.status).toBe(200);
    expect(okLogin.body.token).toBeTypeOf('string');
  });

  it('protects /api/profile and updates diet, allergens, and city coordinates', async () => {
    const app = createApp({
      userRepo: createInMemoryUserRepo(),
      jwtSecret: TEST_SECRET,
    });

    const unauth = await request(app).get('/api/profile');
    expect(unauth.status).toBe(401);

    const signup = await request(app).post('/api/auth/signup').send({
      email: 'ravi@example.com',
      password: 'password123',
      name: 'Ravi',
      city: 'Bengaluru',
      diet: 'nonveg',
      allergens: [],
    });
    const token = signup.body.token;

    const emptyPatch = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(emptyPatch.status).toBe(400);

    const patch = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        diet: 'jain',
        allergens: ['shellfish'],
        city: 'Mumbai',
        defaultBudget: 750,
      });

    expect(patch.status).toBe(200);
    expect(patch.body.user.diet).toBe('jain');
    expect(patch.body.user.allergens).toEqual(['shellfish']);
    expect(patch.body.user.city).toBe('Mumbai');
    expect(patch.body.user.lat).toBeCloseTo(19.076, 3);
    expect(patch.body.user.defaultBudget).toBe(750);
  });

  it('creates isolated eval users on POST /api/eval/token matching the brief contract', async () => {
    const app = createApp({
      userRepo: createInMemoryUserRepo(),
      jwtSecret: TEST_SECRET,
    });

    const res1 = await request(app).post('/api/eval/token').send({
      diet: 'eggetarian',
      allergens: ['peanut'],
      city: 'Hyderabad',
      budget: 500,
    });
    expect(res1.status).toBe(201);
    expect(res1.body.token).toBeTypeOf('string');

    const res2 = await request(app).post('/api/eval/token').send({
      diet: 'jain',
      allergens: ['dairy'],
      city: 'Delhi',
      budget: 350,
    });
    expect(res2.status).toBe(201);
    expect(res2.body.token).not.toBe(res1.body.token);

    const p1 = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${res1.body.token}`);
    const p2 = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${res2.body.token}`);

    expect(p1.body.user.id).not.toBe(p2.body.user.id);
    expect(p1.body.user.diet).toBe('eggetarian');
    expect(p1.body.user.allergens).toEqual(['peanut']);
    expect(p1.body.user.city).toBe('Hyderabad');
    expect(p1.body.user.isEvalUser).toBe(true);
    expect(p2.body.user.diet).toBe('jain');
    expect(p2.body.user.city).toBe('Delhi');

    const invalidDiet = await request(app).post('/api/eval/token').send({
      diet: 'keto',
      allergens: [],
      city: 'Pune',
      budget: 500,
    });
    expect(invalidDiet.status).toBe(400);
  });
});
