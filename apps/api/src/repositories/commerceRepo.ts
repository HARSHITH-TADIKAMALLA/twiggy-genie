import { and, eq } from 'drizzle-orm';
import type { DbInstance } from '../db/index.js';
import {
  cartItems,
  carts,
  dishes,
  orderConfirmations,
  orderItems,
  orders,
  restaurants,
  type Dish,
  type Restaurant,
} from '../db/schema.js';

export interface CartRecord {
  id: string;
  userId: string;
  restaurantId: string | null;
  items: Array<{ dishId: string; quantity: number }>;
}

export interface ConfirmationRecord {
  id: string;
  userId: string;
  restaurantId: string;
  totalAmount: number;
  requiresExtraConfirm: boolean;
  cartSnapshot: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface OrderRecord {
  id: string;
  userId: string;
  restaurantId: string;
  status:
    | 'PLACED'
    | 'ACCEPTED'
    | 'PREPARING'
    | 'OUT_FOR_DELIVERY'
    | 'DELIVERED'
    | 'CANCELLED';
  totalAmount: number;
  etaMinutes: number;
  deliveryAddress: string;
  confirmationId: string | null;
  createdAt: Date;
  updatedAt: Date;
  items: Array<{
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
  }>;
}

export interface CatalogRepository {
  listRestaurants(): Promise<Restaurant[]>;
  getRestaurantById(id: string): Promise<Restaurant | null>;
  listDishesByRestaurant(restaurantId: string): Promise<Dish[]>;
  listAllDishes(): Promise<Dish[]>;
  getDishById(id: string): Promise<Dish | null>;
}

export interface CartRepository {
  getCart(userId: string): Promise<CartRecord | null>;
  setItem(
    userId: string,
    restaurantId: string,
    dishId: string,
    quantity: number
  ): Promise<CartRecord>;
  removeItem(userId: string, dishId: string): Promise<CartRecord | null>;
  clearCart(userId: string): Promise<void>;
}

export interface OrderRepository {
  createConfirmation(
    input: Omit<ConfirmationRecord, 'id' | 'usedAt' | 'createdAt'>
  ): Promise<ConfirmationRecord>;
  getConfirmationById(id: string): Promise<ConfirmationRecord | null>;
  markConfirmationUsed(id: string, usedAt: Date): Promise<void>;
  createOrder(
    input: Omit<OrderRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<OrderRecord>;
  getOrderByIdForUser(orderId: string, userId: string): Promise<OrderRecord | null>;
  listOrdersForUser(userId: string): Promise<OrderRecord[]>;
  updateOrderStatus(
    orderId: string,
    userId: string,
    status: OrderRecord['status']
  ): Promise<OrderRecord | null>;
}

export function createDrizzleCatalogRepo(db: DbInstance): CatalogRepository {
  return {
    async listRestaurants() {
      return db.select().from(restaurants);
    },
    async getRestaurantById(id) {
      const [row] = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, id))
        .limit(1);
      return row ?? null;
    },
    async listDishesByRestaurant(restaurantId) {
      return db
        .select()
        .from(dishes)
        .where(eq(dishes.restaurantId, restaurantId));
    },
    async listAllDishes() {
      return db.select().from(dishes);
    },
    async getDishById(id) {
      const [row] = await db
        .select()
        .from(dishes)
        .where(eq(dishes.id, id))
        .limit(1);
      return row ?? null;
    },
  };
}

export function createDrizzleCartRepo(db: DbInstance): CartRepository {
  async function loadCart(userId: string): Promise<CartRecord | null> {
    const [cart] = await db
      .select()
      .from(carts)
      .where(eq(carts.userId, userId))
      .limit(1);
    if (!cart) return null;
    const items = await db
      .select({ dishId: cartItems.dishId, quantity: cartItems.quantity })
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));
    return {
      id: cart.id,
      userId: cart.userId,
      restaurantId: cart.restaurantId,
      items,
    };
  }

  return {
    getCart: loadCart,
    async setItem(userId, restaurantId, dishId, quantity) {
      await db.transaction(async (tx) => {
        let [cart] = await tx
          .select()
          .from(carts)
          .where(eq(carts.userId, userId))
          .limit(1);
        if (!cart) {
          [cart] = await tx
            .insert(carts)
            .values({ userId, restaurantId })
            .returning();
        } else {
          await tx
            .update(carts)
            .set({ restaurantId, updatedAt: new Date() })
            .where(eq(carts.id, cart.id));
        }

        await tx
          .insert(cartItems)
          .values({ cartId: cart.id, dishId, quantity })
          .onConflictDoUpdate({
            target: [cartItems.cartId, cartItems.dishId],
            set: { quantity },
          });
      });
      return (await loadCart(userId))!;
    },
    async removeItem(userId, dishId) {
      const cart = await loadCart(userId);
      if (!cart) return null;
      await db
        .delete(cartItems)
        .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)));
      const updated = await loadCart(userId);
      if (updated && updated.items.length === 0) {
        await db
          .update(carts)
          .set({ restaurantId: null, updatedAt: new Date() })
          .where(eq(carts.id, updated.id));
        return { ...updated, restaurantId: null };
      }
      return updated;
    },
    async clearCart(userId) {
      const cart = await loadCart(userId);
      if (!cart) return;
      await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
      await db
        .update(carts)
        .set({ restaurantId: null, updatedAt: new Date() })
        .where(eq(carts.id, cart.id));
    },
  };
}

export function createDrizzleOrderRepo(db: DbInstance): OrderRepository {
  async function loadOrder(orderId: string, userId: string): Promise<OrderRecord | null> {
    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
      .limit(1);
    if (!order) return null;
    const items = await db
      .select({
        dishId: orderItems.dishId,
        dishName: orderItems.dishName,
        unitPrice: orderItems.unitPrice,
        quantity: orderItems.quantity,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id));
    return { ...order, items };
  }

  return {
    async createConfirmation(input) {
      const [row] = await db
        .insert(orderConfirmations)
        .values({
          userId: input.userId,
          restaurantId: input.restaurantId,
          totalAmount: input.totalAmount,
          requiresExtraConfirm: input.requiresExtraConfirm,
          cartSnapshot: input.cartSnapshot,
          expiresAt: input.expiresAt,
        })
        .returning();
      return row;
    },
    async getConfirmationById(id) {
      const [row] = await db
        .select()
        .from(orderConfirmations)
        .where(eq(orderConfirmations.id, id))
        .limit(1);
      return row ?? null;
    },
    async markConfirmationUsed(id, usedAt) {
      await db
        .update(orderConfirmations)
        .set({ usedAt })
        .where(eq(orderConfirmations.id, id));
    },
    async createOrder(input) {
      const createdId = await db.transaction(async (tx) => {
        const [order] = await tx
          .insert(orders)
          .values({
            userId: input.userId,
            restaurantId: input.restaurantId,
            status: input.status,
            totalAmount: input.totalAmount,
            etaMinutes: input.etaMinutes,
            deliveryAddress: input.deliveryAddress,
            confirmationId: input.confirmationId,
          })
          .returning();

        if (input.items.length > 0) {
          await tx.insert(orderItems).values(
            input.items.map((item) => ({
              orderId: order.id,
              dishId: item.dishId,
              dishName: item.dishName,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
            }))
          );
        }
        return order.id;
      });
      return (await loadOrder(createdId, input.userId))!;
    },
    getOrderByIdForUser: loadOrder,
    async listOrdersForUser(userId) {
      const rows = await db
        .select()
        .from(orders)
        .where(eq(orders.userId, userId));
      return Promise.all(rows.map((r) => loadOrder(r.id, userId))).then((list) =>
        list.filter((x): x is OrderRecord => x !== null)
      );
    },
    async updateOrderStatus(orderId, userId, status) {
      const [updated] = await db
        .update(orders)
        .set({ status, updatedAt: new Date() })
        .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
        .returning();
      if (!updated) return null;
      return loadOrder(orderId, userId);
    },
  };
}
