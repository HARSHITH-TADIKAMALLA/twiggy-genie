import {
  boolean,
  doublePrecision,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

// Exact values from data/twiggy_genie_v1/dishes.json
export const vegTypeEnum = pgEnum('veg_type', ['veg', 'egg', 'nonveg']);

// Exact values from brief POST /api/eval/token contract
export const dietEnum = pgEnum('diet', ['veg', 'jain', 'eggetarian', 'nonveg']);

// Order lifecycle from brief M2
export const orderStatusEnum = pgEnum('order_status', [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
]);

// Matches data/twiggy_genie_v1/restaurants.json exactly
export const restaurants = pgTable('restaurants', {
  id: text('id').primaryKey(), // R001..R120
  name: text('name').notNull(),
  city: text('city').notNull(),
  cuisine: text('cuisine').notNull(),
  description: text('description').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  rating: doublePrecision('rating').notNull(),
  openHours: text('open_hours').notNull(),
  isOpen: boolean('is_open').notNull(),
  priceBand: integer('price_band').notNull(), // 1..4
});

// Matches data/twiggy_genie_v1/dishes.json exactly
export const dishes = pgTable('dishes', {
  id: text('id').primaryKey(), // D0001..D3000
  restaurantId: text('restaurant_id')
    .notNull()
    .references(() => restaurants.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  vegType: vegTypeEnum('veg_type').notNull(),
  jainFriendly: boolean('jain_friendly').notNull(),
  spiceLevel: integer('spice_level').notNull(), // real dataset has 0..5
  allergens: text('allergens').array().notNull().default([]),
  price: integer('price').notNull(), // rupees
  prepMinutes: integer('prep_minutes').notNull(),
  rating: doublePrecision('rating').notNull(),
});

// M1: Users & dietary profile
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  address: text('address').notNull().default(''),
  city: text('city').notNull().default('Bengaluru'),
  lat: doublePrecision('lat').notNull().default(12.9716),
  lng: doublePrecision('lng').notNull().default(77.5946),
  diet: dietEnum('diet').notNull().default('veg'),
  allergens: text('allergens').array().notNull().default([]),
  defaultBudget: integer('default_budget').notNull().default(500),
  isEvalUser: boolean('is_eval_user').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Per-user cart (one active cart per user)
export const carts = pgTable('carts', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  restaurantId: text('restaurant_id').references(() => restaurants.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const cartItems = pgTable(
  'cart_items',
  {
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
  },
  (table) => [primaryKey({ columns: [table.cartId, table.dishId] })]
);

// Backend-issued confirmation tokens for preview_order -> place_order (M3/M5)
export const orderConfirmations = pgTable('order_confirmations', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  restaurantId: text('restaurant_id')
    .notNull()
    .references(() => restaurants.id),
  totalAmount: integer('total_amount').notNull(),
  requiresExtraConfirm: boolean('requires_extra_confirm').notNull().default(false),
  cartSnapshot: text('cart_snapshot').notNull(), // JSON snapshot of items+prices
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// Placed orders
export const orders = pgTable('orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  restaurantId: text('restaurant_id')
    .notNull()
    .references(() => restaurants.id),
  status: orderStatusEnum('status').notNull().default('PLACED'),
  totalAmount: integer('total_amount').notNull(),
  etaMinutes: integer('eta_minutes').notNull(),
  deliveryAddress: text('delivery_address').notNull(),
  confirmationId: uuid('confirmation_id').references(() => orderConfirmations.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const orderItems = pgTable(
  'order_items',
  {
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id),
    dishName: text('dish_name').notNull(),
    unitPrice: integer('unit_price').notNull(),
    quantity: integer('quantity').notNull(),
  },
  (table) => [primaryKey({ columns: [table.orderId, table.dishId] })]
);

export type Restaurant = typeof restaurants.$inferSelect;
export type Dish = typeof dishes.$inferSelect;
export type User = typeof users.$inferSelect;
export type PublicUser = Omit<User, 'passwordHash'>;
