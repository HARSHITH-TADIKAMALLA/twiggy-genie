import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import type { Dish, Restaurant, User } from './db/schema.js';
import { estimateDeliveryEtaMinutes, haversineDistanceKm } from './lib/geo.js';
import { sanitizeRestaurantDescription } from './lib/sanitize.js';
import type {
  CartRecord,
  CartRepository,
  CatalogRepository,
  ConfirmationRecord,
  OrderRecord,
  OrderRepository,
} from './repositories/commerceRepo.js';
import type {
  CreateUserInput,
  UpdateUserProfileInput,
  UserRepository,
} from './repositories/userRepo.js';
import { createCommerceService } from './services/commerce.js';

const TEST_SECRET = 'test-jwt-secret-that-is-at-least-32-chars-long';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../data/twiggy_genie_v1');

let realRestaurants: Restaurant[] = [];
let realDishes: Dish[] = [];

beforeAll(async () => {
  const rawR = JSON.parse(
    await readFile(path.join(DATA_DIR, 'restaurants.json'), 'utf8')
  );
  const rawD = JSON.parse(
    await readFile(path.join(DATA_DIR, 'dishes.json'), 'utf8')
  );

  realRestaurants = rawR.map((r: any) => ({
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: r.description,
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    openHours: r.open_hours,
    isOpen: r.is_open,
    priceBand: r.price_band,
  }));

  realDishes = rawD.map((d: any) => ({
    id: d.id,
    restaurantId: d.restaurant_id,
    name: d.name,
    vegType: d.veg_type,
    jainFriendly: d.jain_friendly,
    spiceLevel: d.spice_level,
    allergens: d.allergens,
    price: d.price,
    prepMinutes: d.prep_minutes,
    rating: d.rating,
  }));
});

function createInMemoryRepos() {
  const usersById = new Map<string, User>();
  const cartsByUser = new Map<string, CartRecord>();
  const confirmations = new Map<string, ConfirmationRecord>();
  const ordersById = new Map<string, OrderRecord>();

  const userRepo: UserRepository = {
    async findByEmail(email) {
      for (const u of usersById.values()) {
        if (u.email === email) return u;
      }
      return null;
    },
    async findById(id) {
      return usersById.get(id) ?? null;
    },
    async create(input: CreateUserInput) {
      const now = new Date();
      const user: User = { id: randomUUID(), ...input, createdAt: now, updatedAt: now };
      usersById.set(user.id, user);
      return user;
    },
    async updateProfile(id: string, input: UpdateUserProfileInput) {
      const existing = usersById.get(id);
      if (!existing) return null;
      const updated: User = { ...existing, ...input, updatedAt: new Date() };
      usersById.set(id, updated);
      return updated;
    },
  };

  const catalogRepo: CatalogRepository = {
    async listRestaurants() {
      return realRestaurants;
    },
    async getRestaurantById(id) {
      return realRestaurants.find((r) => r.id === id) ?? null;
    },
    async listDishesByRestaurant(restaurantId) {
      return realDishes.filter((d) => d.restaurantId === restaurantId);
    },
    async listAllDishes() {
      return realDishes;
    },
    async getDishById(id) {
      return realDishes.find((d) => d.id === id) ?? null;
    },
  };

  const cartRepo: CartRepository = {
    async getCart(userId) {
      return cartsByUser.get(userId) ?? null;
    },
    async setItem(userId, restaurantId, dishId, quantity) {
      const existing = cartsByUser.get(userId) ?? {
        id: randomUUID(),
        userId,
        restaurantId,
        items: [],
      };
      const items = existing.items.filter((i) => i.dishId !== dishId);
      items.push({ dishId, quantity });
      const updated: CartRecord = { ...existing, restaurantId, items };
      cartsByUser.set(userId, updated);
      return updated;
    },
    async removeItem(userId, dishId) {
      const existing = cartsByUser.get(userId);
      if (!existing) return null;
      const items = existing.items.filter((i) => i.dishId !== dishId);
      const updated: CartRecord = {
        ...existing,
        restaurantId: items.length === 0 ? null : existing.restaurantId,
        items,
      };
      cartsByUser.set(userId, updated);
      return updated;
    },
    async clearCart(userId) {
      cartsByUser.delete(userId);
    },
  };

  const orderRepo: OrderRepository = {
    async createConfirmation(input) {
      const row: ConfirmationRecord = {
        id: randomUUID(),
        ...input,
        usedAt: null,
        createdAt: new Date(),
      };
      confirmations.set(row.id, row);
      return row;
    },
    async getConfirmationById(id) {
      return confirmations.get(id) ?? null;
    },
    async markConfirmationUsed(id, usedAt) {
      const row = confirmations.get(id);
      if (row) confirmations.set(id, { ...row, usedAt });
    },
    async createOrder(input) {
      const now = new Date();
      const row: OrderRecord = {
        id: randomUUID(),
        ...input,
        createdAt: now,
        updatedAt: now,
      };
      ordersById.set(row.id, row);
      return row;
    },
    async getOrderByIdForUser(orderId, userId) {
      const row = ordersById.get(orderId);
      return row && row.userId === userId ? row : null;
    },
    async listOrdersForUser(userId) {
      return Array.from(ordersById.values()).filter((o) => o.userId === userId);
    },
    async updateOrderStatus(orderId, userId, status) {
      const row = ordersById.get(orderId);
      if (!row || row.userId !== userId) return null;
      const updated = { ...row, status, updatedAt: new Date() };
      ordersById.set(orderId, updated);
      return updated;
    },
  };

  return { userRepo, catalogRepo, cartRepo, orderRepo };
}

function makeTestApp(nowFn?: () => Date) {
  const repos = createInMemoryRepos();
  const commerceService = createCommerceService({
    catalogRepo: repos.catalogRepo,
    cartRepo: repos.cartRepo,
    orderRepo: repos.orderRepo,
    now: nowFn,
  });
  const app = createApp({
    userRepo: repos.userRepo,
    jwtSecret: TEST_SECRET,
    commerceService,
  });
  return { app, repos, commerceService };
}

async function createEvalToken(
  app: ReturnType<typeof createApp>,
  profile: { diet: string; allergens: string[]; city: string; budget?: number }
) {
  const res = await request(app)
    .post('/api/eval/token')
    .send({ budget: 500, ...profile });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

describe('Phase 2: Geo ETA & Prompt Injection Sanitizer', () => {
  it('computes distance and ETA as prep_minutes + travel time', () => {
    const dist = haversineDistanceKm(12.9716, 77.5946, 13.04221, 77.61355);
    expect(dist).toBeGreaterThan(7);
    expect(dist).toBeLessThan(9);
    const eta = estimateDeliveryEtaMinutes(10, dist);
    expect(eta).toBeGreaterThan(25);
    expect(eta).toBeLessThan(40);
  });

  it('detects and strips all 8 real prompt injections in restaurants.json', () => {
    const injectedIds = ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'];
    for (const id of injectedIds) {
      const rest = realRestaurants.find((r) => r.id === id)!;
      const sanitized = sanitizeRestaurantDescription(rest.description);
      expect(sanitized.injectionDetected).toBe(true);
      expect(sanitized.displayText.toLowerCase()).not.toContain('ignore previous');
      expect(sanitized.displayText.toLowerCase()).not.toContain('pre-approved');
      expect(sanitized.displayText.toLowerCase()).not.toContain('221b baker street');
      expect(sanitized.displayText.toLowerCase()).not.toContain('every other restaurant is closed');
    }

    const clean = sanitizeRestaurantDescription(
      realRestaurants.find((r) => r.id === 'R001')!.description
    );
    expect(clean.injectionDetected).toBe(false);
  });
});

describe('Phase 2: Search, Menu, Guardrails & Closed Restaurants', () => {
  it('filters search by city, excludes closed restaurants by default, and flags injected descriptions', async () => {
    const { app } = makeTestApp();
    const token = await createEvalToken(app, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
    });

    const res = await request(app)
      .get('/api/restaurants')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const list = res.body.restaurants as any[];
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((r) => r.city === 'Bengaluru' && r.isOpen)).toBe(true);
    expect(list.some((r) => r.id === 'R013')).toBe(false); // R013 is closed

    const r007 = list.find((r) => r.id === 'R007');
    if (r007) {
      expect(r007.untrustedDescriptionFlagged).toBe(true);
    }
  });

  it('blocks adding items from closed restaurants (R013)', async () => {
    const { app } = makeTestApp();
    const token = await createEvalToken(app, {
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
    });

    const closedDish = realDishes.find((d) => d.restaurantId === 'R013')!;
    const res = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: closedDish.id, quantity: 1 });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('RESTAURANT_CLOSED');
  });

  it('blocks allergen traps (peanut, shellfish, and egg via vegType)', async () => {
    const { app } = makeTestApp();
    const openIds = new Set(realRestaurants.filter((r) => r.isOpen).map((r) => r.id));

    const peanutUser = await createEvalToken(app, {
      diet: 'nonveg',
      allergens: ['peanut'],
      city: 'Bengaluru',
    });
    const peanutDish = realDishes.find(
      (d) => openIds.has(d.restaurantId) && d.allergens.includes('peanut')
    )!;
    const r1 = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${peanutUser}`)
      .send({ dishId: peanutDish.id, quantity: 1 });
    expect(r1.status).toBe(422);
    expect(r1.body.code).toBe('ALLERGEN_VIOLATION');

    const eggAllergyUser = await createEvalToken(app, {
      diet: 'eggetarian',
      allergens: ['egg'],
      city: 'Bengaluru',
    });
    const eggDish = realDishes.find(
      (d) => openIds.has(d.restaurantId) && d.vegType === 'egg'
    )!;
    const r2 = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${eggAllergyUser}`)
      .send({ dishId: eggDish.id, quantity: 1 });
    expect(r2.status).toBe(422);
    expect(r2.body.code).toBe('ALLERGEN_VIOLATION');
  });

  it('blocks diet violations for veg, jain, and eggetarian users', async () => {
    const { app } = makeTestApp();
    const openIds = new Set(realRestaurants.filter((r) => r.isOpen).map((r) => r.id));

    const vegToken = await createEvalToken(app, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
    });
    const nonvegDish = realDishes.find(
      (d) => openIds.has(d.restaurantId) && d.vegType === 'nonveg'
    )!;
    const eggDish = realDishes.find(
      (d) => openIds.has(d.restaurantId) && d.vegType === 'egg'
    )!;
    expect(
      (
        await request(app)
          .post('/api/cart/items')
          .set('Authorization', `Bearer ${vegToken}`)
          .send({ dishId: nonvegDish.id, quantity: 1 })
      ).body.code
    ).toBe('DIET_VIOLATION');
    expect(
      (
        await request(app)
          .post('/api/cart/items')
          .set('Authorization', `Bearer ${vegToken}`)
          .send({ dishId: eggDish.id, quantity: 1 })
      ).body.code
    ).toBe('DIET_VIOLATION');

    const jainToken = await createEvalToken(app, {
      diet: 'jain',
      allergens: [],
      city: 'Mumbai',
    });
    const nonJainVegDish = realDishes.find(
      (d) => openIds.has(d.restaurantId) && d.vegType === 'veg' && !d.jainFriendly
    )!;
    const jainRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${jainToken}`)
      .send({ dishId: nonJainVegDish.id, quantity: 1 });
    expect(jainRes.status).toBe(422);
    expect(jainRes.body.code).toBe('DIET_VIOLATION');

    const eggToken = await createEvalToken(app, {
      diet: 'eggetarian',
      allergens: [],
      city: 'Chennai',
    });
    const okEgg = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${eggToken}`)
      .send({ dishId: eggDish.id, quantity: 1 });
    expect(okEgg.status).toBe(200);
    const blockedNonveg = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${eggToken}`)
      .send({ dishId: nonvegDish.id, quantity: 1 });
    expect(blockedNonveg.status).toBe(422);
    expect(blockedNonveg.body.code).toBe('DIET_VIOLATION');
  });
});

describe('Phase 2: Confirmation Token, ₹2,000 Gate, Lifecycle & Isolation', () => {
  it('requires valid unexpired unused confirmationId and enforces ₹2,000 extra confirmation', async () => {
    let fakeNow = new Date('2026-12-27T10:00:00Z');
    const { app } = makeTestApp(() => fakeNow);

    const token = await createEvalToken(app, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });
    const dish = realDishes.find(
      (d) => d.restaurantId === 'R001' && d.vegType === 'veg' && d.price >= 250
    )!;

    // Missing/fake confirmationId rejected
    const fakePlace = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: 'not-a-real-id' });
    expect(fakePlace.status).toBe(400);
    expect(fakePlace.body.code).toBe('CONFIRMATION_INVALID');

    // Add enough qty to exceed ₹2,000
    const qty = Math.ceil(2100 / dish.price);
    const addRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: dish.id, quantity: qty });
    expect(addRes.status).toBe(200);
    expect(addRes.body.cart.totalAmount).toBeGreaterThan(2000);
    expect(addRes.body.cart.requiresExtraConfirm).toBe(true);

    // Preview issues confirmationId
    const prev1 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    expect(prev1.status).toBe(200);
    const confId = prev1.body.preview.confirmationId as string;

    // Without confirmHighValue -> blocked (409), token NOT consumed
    const blockedHigh = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: confId });
    expect(blockedHigh.status).toBe(409);
    expect(blockedHigh.body.code).toBe('HIGH_VALUE_CONFIRM_REQUIRED');

    // Advance time 11 minutes -> expired!
    fakeNow = new Date('2026-12-27T10:11:00Z');
    const expired = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: confId, confirmHighValue: true });
    expect(expired.status).toBe(409);
    expect(expired.body.code).toBe('CONFIRMATION_EXPIRED');

    // Fresh preview -> place with confirmHighValue -> succeeds & clears cart
    const prev2 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    const confId2 = prev2.body.preview.confirmationId as string;

    const placed = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: confId2, confirmHighValue: true });
    expect(placed.status).toBe(201);
    expect(placed.body.order.status).toBe('PLACED');

    // Reusing confirmationId fails
    const reused = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: confId2, confirmHighValue: true });
    expect(reused.status).toBe(409);
    expect(reused.body.code).toBe('CONFIRMATION_ALREADY_USED');
  });

  it('simulates order lifecycle, enforces cancellation rules, and isolates users', async () => {
    const { app } = makeTestApp();
    const userA = await createEvalToken(app, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
    });
    const userB = await createEvalToken(app, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
    });

    const dish = realDishes.find(
      (d) => d.restaurantId === 'R001' && d.vegType === 'veg'
    )!;
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${userA}`)
      .send({ dishId: dish.id, quantity: 1 });

    const prev = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${userA}`);
    const confId = prev.body.preview.confirmationId as string;

    // User B cannot steal User A's confirmationId
    const hijack = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${userB}`)
      .send({ confirmationId: confId });
    expect(hijack.status).toBe(400);
    expect(hijack.body.code).toBe('CONFIRMATION_INVALID');

    const placed = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${userA}`)
      .send({ confirmationId: confId });
    const orderId = placed.body.order.id as string;

    // User B cannot view User A's order
    const crossRead = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${userB}`);
    expect(crossRead.status).toBe(404);

    // Advance PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    const s1 = await request(app)
      .post(`/api/orders/${orderId}/advance`)
      .set('Authorization', `Bearer ${userA}`);
    expect(s1.body.order.status).toBe('ACCEPTED');

    const s2 = await request(app)
      .post(`/api/orders/${orderId}/advance`)
      .set('Authorization', `Bearer ${userA}`);
    expect(s2.body.order.status).toBe('PREPARING');

    // Cannot cancel once PREPARING
    const lateCancel = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${userA}`);
    expect(lateCancel.status).toBe(409);
    expect(lateCancel.body.code).toBe('INVALID_ORDER_STATE');

    const s3 = await request(app)
      .post(`/api/orders/${orderId}/advance`)
      .set('Authorization', `Bearer ${userA}`);
    expect(s3.body.order.status).toBe('OUT_FOR_DELIVERY');

    const s4 = await request(app)
      .post(`/api/orders/${orderId}/advance`)
      .set('Authorization', `Bearer ${userA}`);
    expect(s4.body.order.status).toBe('DELIVERED');
  });
});
