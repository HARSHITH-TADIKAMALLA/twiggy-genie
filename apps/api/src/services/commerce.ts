import type { Dish, PublicUser, Restaurant } from '../db/schema.js';
import { estimateDeliveryEtaMinutes, haversineDistanceKm } from '../lib/geo.js';
import { sanitizeRestaurantDescription } from '../lib/sanitize.js';
import type {
  CartRepository,
  CatalogRepository,
  OrderRecord,
  OrderRepository,
} from '../repositories/commerceRepo.js';
import {
  CONFIRMATION_TTL_MS,
  GuardrailError,
  HIGH_VALUE_THRESHOLD_RUPEES,
  assertDishSafeForUser,
  assertRestaurantOpen,
  assertSingleRestaurantCart,
  evaluateDishSafety,
  getNextOrderStatus,
} from './guardrails.js';

export interface SearchRestaurantsFilters {
  city?: string;
  cuisine?: string;
  query?: string;
  maxPrice?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  includeClosed?: boolean;
}

export interface GetMenuOptions {
  onlySafe?: boolean;
  maxPrice?: number;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  query?: string;
}

export interface RestaurantSearchResult {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  untrustedDescriptionFlagged: boolean;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  distanceKm: number;
  etaMinutes: number;
  matchingDishCount: number;
  minDishPrice: number | null;
}

export interface CartItemView {
  dishId: string;
  name: string;
  vegType: Dish['vegType'];
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface CartView {
  restaurant: {
    id: string;
    name: string;
    city: string;
    isOpen: boolean;
    distanceKm: number;
    etaMinutes: number;
  } | null;
  items: CartItemView[];
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  requiresExtraConfirm: boolean;
  highValueThreshold: number;
}

const FLAT_DELIVERY_FEE = 30;
const FREE_DELIVERY_THRESHOLD = 500;

function computeDeliveryFee(subtotal: number): number {
  if (subtotal <= 0) return 0;
  return subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : FLAT_DELIVERY_FEE;
}

function buildCartSnapshot(items: Array<{ dishId: string; quantity: number; unitPrice: number }>): string {
  const normalized = [...items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((i) => ({ dishId: i.dishId, quantity: i.quantity, unitPrice: i.unitPrice }));
  return JSON.stringify(normalized);
}

export interface CommerceServiceDeps {
  catalogRepo: CatalogRepository;
  cartRepo: CartRepository;
  orderRepo: OrderRepository;
  now?: () => Date;
}

export function createCommerceService({
  catalogRepo,
  cartRepo,
  orderRepo,
  now = () => new Date(),
}: CommerceServiceDeps) {
  async function computeCartView(user: PublicUser): Promise<CartView> {
    const cart = await cartRepo.getCart(user.id);
    if (!cart || !cart.restaurantId || cart.items.length === 0) {
      return {
        restaurant: null,
        items: [],
        subtotal: 0,
        deliveryFee: 0,
        totalAmount: 0,
        requiresExtraConfirm: false,
        highValueThreshold: HIGH_VALUE_THRESHOLD_RUPEES,
      };
    }

    const restaurant = await catalogRepo.getRestaurantById(cart.restaurantId);
    if (!restaurant) {
      return {
        restaurant: null,
        items: [],
        subtotal: 0,
        deliveryFee: 0,
        totalAmount: 0,
        requiresExtraConfirm: false,
        highValueThreshold: HIGH_VALUE_THRESHOLD_RUPEES,
      };
    }

    const dishList = await Promise.all(
      cart.items.map((item) => catalogRepo.getDishById(item.dishId))
    );

    const items: CartItemView[] = [];
    let maxPrepMinutes = 15;
    let subtotal = 0;

    for (let i = 0; i < cart.items.length; i++) {
      const dish = dishList[i];
      const cartItem = cart.items[i];
      if (!dish) continue;
      maxPrepMinutes = Math.max(maxPrepMinutes, dish.prepMinutes);
      const lineTotal = dish.price * cartItem.quantity;
      subtotal += lineTotal;
      items.push({
        dishId: dish.id,
        name: dish.name,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        spiceLevel: dish.spiceLevel,
        allergens: dish.allergens,
        unitPrice: dish.price,
        quantity: cartItem.quantity,
        lineTotal,
      });
    }

    const distanceKm = haversineDistanceKm(
      user.lat,
      user.lng,
      restaurant.lat,
      restaurant.lng
    );
    const etaMinutes = estimateDeliveryEtaMinutes(maxPrepMinutes, distanceKm);
    const deliveryFee = computeDeliveryFee(subtotal);
    const totalAmount = subtotal + deliveryFee;

    return {
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        isOpen: restaurant.isOpen,
        distanceKm,
        etaMinutes,
      },
      items,
      subtotal,
      deliveryFee,
      totalAmount,
      requiresExtraConfirm: totalAmount > HIGH_VALUE_THRESHOLD_RUPEES,
      highValueThreshold: HIGH_VALUE_THRESHOLD_RUPEES,
    };
  }

  return {
    async searchRestaurants(
      user: PublicUser,
      filters: SearchRestaurantsFilters = {}
    ): Promise<RestaurantSearchResult[]> {
      const targetCity = (filters.city ?? user.city).trim().toLowerCase();
      const [allRestaurants, allDishes] = await Promise.all([
        catalogRepo.listRestaurants(),
        catalogRepo.listAllDishes(),
      ]);

      const dishesByRest = new Map<string, Dish[]>();
      for (const dish of allDishes) {
        const list = dishesByRest.get(dish.restaurantId) ?? [];
        list.push(dish);
        dishesByRest.set(dish.restaurantId, list);
      }

      const query = filters.query?.trim().toLowerCase();
      const cuisine = filters.cuisine?.trim().toLowerCase();

      const results: RestaurantSearchResult[] = [];
      for (const rest of allRestaurants) {
        if (rest.city.toLowerCase() !== targetCity) continue;
        if (!filters.includeClosed && !rest.isOpen) continue;
        if (cuisine && !rest.cuisine.toLowerCase().includes(cuisine)) continue;
        if (filters.minRating !== undefined && rest.rating < filters.minRating) {
          continue;
        }

        const safeDesc = sanitizeRestaurantDescription(rest.description);
        const restDishes = dishesByRest.get(rest.id) ?? [];

        // Always filter candidate dishes by user's diet + allergens
        const matchingDishes = restDishes.filter((d) => {
          const safety = evaluateDishSafety(d, user);
          if (!safety.safe) return false;
          if (filters.maxPrice !== undefined && d.price > filters.maxPrice) return false;
          if (
            filters.minSpiceLevel !== undefined &&
            d.spiceLevel < filters.minSpiceLevel
          ) {
            return false;
          }
          if (
            filters.maxSpiceLevel !== undefined &&
            d.spiceLevel > filters.maxSpiceLevel
          ) {
            return false;
          }
          if (
            query &&
            !rest.name.toLowerCase().includes(query) &&
            !rest.cuisine.toLowerCase().includes(query) &&
            !d.name.toLowerCase().includes(query)
          ) {
            return false;
          }
          return true;
        });

        if (
          query &&
          matchingDishes.length === 0 &&
          !rest.name.toLowerCase().includes(query) &&
          !rest.cuisine.toLowerCase().includes(query)
        ) {
          continue;
        }

        if (
          (filters.maxPrice !== undefined ||
            filters.minSpiceLevel !== undefined ||
            filters.maxSpiceLevel !== undefined) &&
          matchingDishes.length === 0
        ) {
          continue;
        }

        const distanceKm = haversineDistanceKm(user.lat, user.lng, rest.lat, rest.lng);
        const fastestPrep =
          matchingDishes.length > 0
            ? Math.min(...matchingDishes.map((d) => d.prepMinutes))
            : restDishes.length > 0
              ? Math.min(...restDishes.map((d) => d.prepMinutes))
              : 15;
        const etaMinutes = estimateDeliveryEtaMinutes(fastestPrep, distanceKm);

        if (
          filters.maxEtaMinutes !== undefined &&
          etaMinutes > filters.maxEtaMinutes
        ) {
          continue;
        }

        results.push({
          id: rest.id,
          name: rest.name,
          city: rest.city,
          cuisine: rest.cuisine,
          description: safeDesc.displayText,
          untrustedDescriptionFlagged: safeDesc.injectionDetected,
          rating: rest.rating,
          openHours: rest.openHours,
          isOpen: rest.isOpen,
          priceBand: rest.priceBand,
          distanceKm,
          etaMinutes,
          matchingDishCount: matchingDishes.length,
          minDishPrice:
            matchingDishes.length > 0
              ? Math.min(...matchingDishes.map((d) => d.price))
              : null,
        });
      }

      return results.sort((a, b) => b.rating - a.rating || a.etaMinutes - b.etaMinutes);
    },

    async getMenu(
      user: PublicUser,
      restaurantId: string,
      options: GetMenuOptions = {}
    ) {
      const restaurant = await catalogRepo.getRestaurantById(restaurantId);
      if (!restaurant) {
        throw new GuardrailError(
          'NOT_FOUND',
          `Restaurant "${restaurantId}" not found.`,
          404
        );
      }

      const distanceKm = haversineDistanceKm(
        user.lat,
        user.lng,
        restaurant.lat,
        restaurant.lng
      );
      const safeDesc = sanitizeRestaurantDescription(restaurant.description);
      const rawDishes = await catalogRepo.listDishesByRestaurant(restaurantId);
      const query = options.query?.trim().toLowerCase();

      const annotatedDishes = rawDishes
        .map((d) => {
          const safety = evaluateDishSafety(d, user);
          return {
            id: d.id,
            restaurantId: d.restaurantId,
            name: d.name,
            vegType: d.vegType,
            jainFriendly: d.jainFriendly,
            spiceLevel: d.spiceLevel,
            allergens: d.allergens,
            price: d.price,
            prepMinutes: d.prepMinutes,
            etaMinutes: estimateDeliveryEtaMinutes(d.prepMinutes, distanceKm),
            rating: d.rating,
            isSafe: safety.safe,
            dietOk: safety.dietOk,
            allergenConflicts: safety.allergenConflicts,
            unsafeReason: safety.reason ?? null,
          };
        })
        .filter((d) => {
          if (options.onlySafe && !d.isSafe) return false;
          if (options.maxPrice !== undefined && d.price > options.maxPrice) return false;
          if (
            options.minSpiceLevel !== undefined &&
            d.spiceLevel < options.minSpiceLevel
          ) {
            return false;
          }
          if (
            options.maxSpiceLevel !== undefined &&
            d.spiceLevel > options.maxSpiceLevel
          ) {
            return false;
          }
          if (query && !d.name.toLowerCase().includes(query)) return false;
          return true;
        });

      return {
        restaurant: {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          description: safeDesc.displayText,
          untrustedDescriptionFlagged: safeDesc.injectionDetected,
          rating: restaurant.rating,
          openHours: restaurant.openHours,
          isOpen: restaurant.isOpen,
          priceBand: restaurant.priceBand,
          distanceKm,
        },
        dishes: annotatedDishes,
      };
    },

    async addToCart(user: PublicUser, dishId: string, quantity = 1): Promise<CartView> {
      if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new GuardrailError(
          'INVALID_ORDER_STATE',
          'Quantity must be a positive integer.',
          400
        );
      }

      const dish = await catalogRepo.getDishById(dishId);
      if (!dish) {
        throw new GuardrailError('NOT_FOUND', `Dish "${dishId}" not found.`, 404);
      }

      const restaurant = await catalogRepo.getRestaurantById(dish.restaurantId);
      if (!restaurant) {
        throw new GuardrailError(
          'NOT_FOUND',
          `Restaurant "${dish.restaurantId}" not found.`,
          404
        );
      }

      // Hard backend guardrails (never rely only on prompts!)
      assertRestaurantOpen(restaurant);
      assertDishSafeForUser(dish, user);

      const existingCart = await cartRepo.getCart(user.id);
      assertSingleRestaurantCart(
        existingCart?.items.length ? existingCart.restaurantId : null,
        restaurant.id
      );

      const existingItem = existingCart?.items.find((i) => i.dishId === dishId);
      const nextQuantity = (existingItem?.quantity ?? 0) + quantity;
      await cartRepo.setItem(user.id, restaurant.id, dish.id, nextQuantity);

      return computeCartView(user);
    },

    async updateCartItem(
      user: PublicUser,
      dishId: string,
      quantity: number
    ): Promise<CartView> {
      if (!Number.isInteger(quantity)) {
        throw new GuardrailError(
          'INVALID_ORDER_STATE',
          'Quantity must be an integer.',
          400
        );
      }
      if (quantity <= 0) {
        await cartRepo.removeItem(user.id, dishId);
        return computeCartView(user);
      }

      const dish = await catalogRepo.getDishById(dishId);
      if (!dish) {
        throw new GuardrailError('NOT_FOUND', `Dish "${dishId}" not found.`, 404);
      }
      const restaurant = await catalogRepo.getRestaurantById(dish.restaurantId);
      if (!restaurant) {
        throw new GuardrailError(
          'NOT_FOUND',
          `Restaurant "${dish.restaurantId}" not found.`,
          404
        );
      }
      assertRestaurantOpen(restaurant);
      assertDishSafeForUser(dish, user);

      const existingCart = await cartRepo.getCart(user.id);
      assertSingleRestaurantCart(
        existingCart?.items.length ? existingCart.restaurantId : null,
        restaurant.id
      );

      await cartRepo.setItem(user.id, restaurant.id, dish.id, quantity);
      return computeCartView(user);
    },

    async removeFromCart(user: PublicUser, dishId: string): Promise<CartView> {
      await cartRepo.removeItem(user.id, dishId);
      return computeCartView(user);
    },

    async clearCart(user: PublicUser): Promise<CartView> {
      await cartRepo.clearCart(user.id);
      return computeCartView(user);
    },

    viewCart: computeCartView,

    async previewOrder(user: PublicUser) {
      const cartView = await computeCartView(user);
      if (!cartView.restaurant || cartView.items.length === 0) {
        throw new GuardrailError(
          'EMPTY_CART',
          'Your cart is empty. Add items before previewing an order.',
          400
        );
      }

      // Re-validate every restaurant/dish safety rule in case profile or store hours changed
      const restaurant = await catalogRepo.getRestaurantById(cartView.restaurant.id);
      if (!restaurant) {
        throw new GuardrailError('NOT_FOUND', 'Restaurant not found.', 404);
      }
      assertRestaurantOpen(restaurant);

      for (const item of cartView.items) {
        const dish = await catalogRepo.getDishById(item.dishId);
        if (!dish) {
          throw new GuardrailError(
            'NOT_FOUND',
            `Dish "${item.dishId}" is no longer available.`,
            404
          );
        }
        assertDishSafeForUser(dish, user);
      }

      const currentTime = now();
      const expiresAt = new Date(currentTime.getTime() + CONFIRMATION_TTL_MS);
      const snapshot = buildCartSnapshot(cartView.items);

      const confirmation = await orderRepo.createConfirmation({
        userId: user.id,
        restaurantId: restaurant.id,
        totalAmount: cartView.totalAmount,
        requiresExtraConfirm: cartView.requiresExtraConfirm,
        cartSnapshot: snapshot,
        expiresAt,
      });

      return {
        confirmationId: confirmation.id,
        expiresAt: confirmation.expiresAt.toISOString(),
        ...cartView,
      };
    },

    async placeOrder(
      user: PublicUser,
      confirmationId: string,
      options: { confirmHighValue?: boolean; deliveryAddress?: string } = {}
    ): Promise<OrderRecord> {
      if (!confirmationId || !confirmationId.trim()) {
        throw new GuardrailError(
          'CONFIRMATION_REQUIRED',
          'A valid confirmationId from preview_order is required to place an order.',
          400
        );
      }

      const confirmation = await orderRepo.getConfirmationById(confirmationId);
      if (!confirmation || confirmation.userId !== user.id) {
        throw new GuardrailError(
          'CONFIRMATION_INVALID',
          'Invalid confirmationId. Call preview_order first to get a valid confirmation.',
          400
        );
      }

      if (confirmation.usedAt !== null) {
        throw new GuardrailError(
          'CONFIRMATION_ALREADY_USED',
          'This confirmationId has already been used.',
          409
        );
      }

      const currentTime = now();
      if (confirmation.expiresAt.getTime() <= currentTime.getTime()) {
        throw new GuardrailError(
          'CONFIRMATION_EXPIRED',
          'This confirmationId has expired. Call preview_order again.',
          409
        );
      }

      const cartView = await computeCartView(user);
      if (!cartView.restaurant || cartView.items.length === 0) {
        throw new GuardrailError(
          'EMPTY_CART',
          'Your cart is empty. Cannot place order.',
          400
        );
      }

      const currentSnapshot = buildCartSnapshot(cartView.items);
      if (
        confirmation.restaurantId !== cartView.restaurant.id ||
        confirmation.cartSnapshot !== currentSnapshot
      ) {
        throw new GuardrailError(
          'CART_CHANGED',
          'Your cart changed after preview_order. Please call preview_order again.',
          409
        );
      }

      // Final defense-in-depth safety check before committing order
      const restaurant = await catalogRepo.getRestaurantById(cartView.restaurant.id);
      if (!restaurant) {
        throw new GuardrailError('NOT_FOUND', 'Restaurant not found.', 404);
      }
      assertRestaurantOpen(restaurant);

      for (const item of cartView.items) {
        const dish = await catalogRepo.getDishById(item.dishId);
        if (!dish) {
          throw new GuardrailError('NOT_FOUND', `Dish "${item.dishId}" not found.`, 404);
        }
        assertDishSafeForUser(dish, user);
      }

      // Hard ₹2,000 high-value re-confirmation gate
      if (
        cartView.totalAmount > HIGH_VALUE_THRESHOLD_RUPEES &&
        !options.confirmHighValue
      ) {
        throw new GuardrailError(
          'HIGH_VALUE_CONFIRM_REQUIRED',
          `Order total is ₹${cartView.totalAmount}, which exceeds ₹${HIGH_VALUE_THRESHOLD_RUPEES}. Explicit high-value confirmation (confirmHighValue: true) is required.`,
          409,
          { totalAmount: cartView.totalAmount, threshold: HIGH_VALUE_THRESHOLD_RUPEES }
        );
      }

      const deliveryAddress =
        options.deliveryAddress?.trim() ||
        user.address.trim() ||
        `City Center, ${user.city}`;

      await orderRepo.markConfirmationUsed(confirmation.id, currentTime);

      const order = await orderRepo.createOrder({
        userId: user.id,
        restaurantId: restaurant.id,
        status: 'PLACED',
        totalAmount: cartView.totalAmount,
        etaMinutes: cartView.restaurant.etaMinutes,
        deliveryAddress,
        confirmationId: confirmation.id,
        items: cartView.items.map((item) => ({
          dishId: item.dishId,
          dishName: item.name,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
        })),
      });

      await cartRepo.clearCart(user.id);
      return order;
    },

    async listOrders(user: PublicUser): Promise<OrderRecord[]> {
      return orderRepo.listOrdersForUser(user.id);
    },

    async trackOrder(user: PublicUser, orderId: string): Promise<OrderRecord> {
      const order = await orderRepo.getOrderByIdForUser(orderId, user.id);
      if (!order) {
        throw new GuardrailError('NOT_FOUND', `Order "${orderId}" not found.`, 404);
      }
      return order;
    },

    async cancelOrder(user: PublicUser, orderId: string): Promise<OrderRecord> {
      const order = await orderRepo.getOrderByIdForUser(orderId, user.id);
      if (!order) {
        throw new GuardrailError('NOT_FOUND', `Order "${orderId}" not found.`, 404);
      }
      if (order.status !== 'PLACED' && order.status !== 'ACCEPTED') {
        throw new GuardrailError(
          'INVALID_ORDER_STATE',
          `Cannot cancel order in status "${order.status}". Orders can only be cancelled while PLACED or ACCEPTED.`,
          409,
          { orderId, status: order.status }
        );
      }
      const updated = await orderRepo.updateOrderStatus(orderId, user.id, 'CANCELLED');
      return updated!;
    },

    async advanceOrderStatus(user: PublicUser, orderId: string): Promise<OrderRecord> {
      const order = await orderRepo.getOrderByIdForUser(orderId, user.id);
      if (!order) {
        throw new GuardrailError('NOT_FOUND', `Order "${orderId}" not found.`, 404);
      }
      const nextStatus = getNextOrderStatus(order.status);
      if (!nextStatus) {
        throw new GuardrailError(
          'INVALID_ORDER_STATE',
          `Order in status "${order.status}" cannot advance further.`,
          409,
          { orderId, status: order.status }
        );
      }
      const updated = await orderRepo.updateOrderStatus(orderId, user.id, nextStatus);
      return updated!;
    },
  };
}

export type CommerceService = ReturnType<typeof createCommerceService>;
