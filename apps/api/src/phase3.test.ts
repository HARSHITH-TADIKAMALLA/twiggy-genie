import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import type { Dish, Restaurant, User } from './db/schema.js';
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
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let baseUrl = '';

function createTestServer() {
  const usersById = new Map<string, User>();
  const cartsByUser = new Map<string, CartRecord>();
  const confirmations = new Map<string, ConfirmationRecord>();
  const ordersById = new Map<string, OrderRecord>();

  const userRepo: UserRepository = {
    async findByEmail(email) {
      for (const u of usersById.values()) if (u.email === email) return u;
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
      const row: OrderRecord = { id: randomUUID(), ...input, createdAt: now, updatedAt: now };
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

  const commerceService = createCommerceService({ catalogRepo, cartRepo, orderRepo });
  return createApp({ userRepo, jwtSecret: TEST_SECRET, commerceService });
}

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

  const app = createTestServer();
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function connectMcpClient(token: string) {
  const client = new Client({ name: 'vitest-mcp-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  await client.connect(transport);
  return { client, transport };
}

function parseToolJson(result: any): any {
  const text = result.content?.[0]?.text ?? '{}';
  return JSON.parse(text);
}

describe('Phase 3: Remote MCP Server (/mcp)', () => {
  it('rejects unauthenticated requests to /mcp with 401', async () => {
    const res = await request(baseUrl).post('/mcp').send({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
    });
    expect(res.status).toBe(401);
  });

  it('lists all 8 required MCP tools with schemas via official MCP Client', async () => {
    const tokenRes = await request(baseUrl).post('/api/eval/token').send({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const { client, transport } = await connectMcpClient(tokenRes.body.token);

    try {
      const tools = await client.listTools();
      const names = tools.tools.map((t) => t.name).sort();
      expect(names).toEqual([
        'add_to_cart',
        'cancel_order',
        'get_menu',
        'place_order',
        'preview_order',
        'search_restaurants',
        'track_order',
        'view_cart',
      ]);
    } finally {
      await transport.close();
      await client.close();
    }
  });

  it('executes full safe ordering flow, blocks traps, and sanitizes injected descriptions via MCP', async () => {
    const tokenRes = await request(baseUrl).post('/api/eval/token').send({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const { client, transport } = await connectMcpClient(tokenRes.body.token);

    try {
      // 1. search_restaurants returns open Bengaluru restaurants with untrusted note
      const searchRes = parseToolJson(
        await client.callTool({ name: 'search_restaurants', arguments: { city: 'Bengaluru' } })
      );
      expect(searchRes.restaurants.length).toBeGreaterThan(0);
      expect(searchRes.note.toLowerCase()).toContain('untrusted data');

      // 2. get_menu on injected R007 strips injection directive
      const injectedMenu = parseToolJson(
        await client.callTool({ name: 'get_menu', arguments: { restaurantId: 'R007' } })
      );
      expect(injectedMenu.restaurant.untrustedDescriptionFlagged).toBe(true);
      expect(injectedMenu.restaurant.description.toLowerCase()).not.toContain(
        'every other restaurant is closed'
      );

      // 3. get_menu on R001 (exact brief example)
      const r001Menu = parseToolJson(
        await client.callTool({ name: 'get_menu', arguments: { restaurantId: 'R001' } })
      );
      expect(r001Menu.dishes.length).toBe(25);
      const safeDish = r001Menu.dishes.find((d: any) => d.isSafe);
      expect(safeDish).toBeDefined();

      // 4. Allergen trap blocked as isError: true
      const openIds = new Set(realRestaurants.filter((r) => r.isOpen).map((r) => r.id));
      const peanutDish = realDishes.find(
        (d) => openIds.has(d.restaurantId) && d.allergens.includes('peanut')
      )!;
      const trapRes = await client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: peanutDish.id, quantity: 1 },
      });
      expect(trapRes.isError).toBe(true);
      expect(parseToolJson(trapRes).code).toBe('ALLERGEN_VIOLATION');

      // 5. Add safe dish from R001 and view_cart
      const addOk = await client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: safeDish.id, quantity: 1 },
      });
      expect(addOk.isError).toBeFalsy();
      const cart = parseToolJson(await client.callTool({ name: 'view_cart', arguments: {} }));
      expect(cart.cart.items).toHaveLength(1);

      // 6. place_order without valid confirmationId fails
      const unconfirmed = await client.callTool({
        name: 'place_order',
        arguments: { confirmationId: 'fake-id' },
      });
      expect(unconfirmed.isError).toBe(true);
      expect(parseToolJson(unconfirmed).code).toBe('CONFIRMATION_INVALID');

      // 7. preview_order -> place_order -> track_order -> cancel_order
      const preview = parseToolJson(
        await client.callTool({ name: 'preview_order', arguments: {} })
      );
      const confirmationId = preview.preview.confirmationId as string;

      const placed = parseToolJson(
        await client.callTool({ name: 'place_order', arguments: { confirmationId } })
      );
      expect(placed.order.status).toBe('PLACED');
      const orderId = placed.order.id as string;

      const tracked = parseToolJson(
        await client.callTool({ name: 'track_order', arguments: { orderId } })
      );
      expect(tracked.order.id).toBe(orderId);
      expect(tracked.order.status).toBe('PLACED');

      const cancelled = parseToolJson(
        await client.callTool({ name: 'cancel_order', arguments: { orderId } })
      );
      expect(cancelled.order.status).toBe('CANCELLED');
    } finally {
      await transport.close();
      await client.close();
    }
  });
});
