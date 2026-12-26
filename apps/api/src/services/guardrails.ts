import type { Dish, PublicUser, Restaurant } from '../db/schema.js';
import type { Diet } from '../lib/constants.js';

export const HIGH_VALUE_THRESHOLD_RUPEES = 2000;
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const ORDER_LIFECYCLE = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export type GuardrailErrorCode =
  | 'ALLERGEN_VIOLATION'
  | 'DIET_VIOLATION'
  | 'RESTAURANT_CLOSED'
  | 'MULTIPLE_RESTAURANTS'
  | 'EMPTY_CART'
  | 'CONFIRMATION_REQUIRED'
  | 'CONFIRMATION_INVALID'
  | 'CONFIRMATION_EXPIRED'
  | 'CONFIRMATION_ALREADY_USED'
  | 'CART_CHANGED'
  | 'HIGH_VALUE_CONFIRM_REQUIRED'
  | 'INVALID_ORDER_STATE'
  | 'NOT_FOUND';

export class GuardrailError extends Error {
  constructor(
    public readonly code: GuardrailErrorCode,
    message: string,
    public readonly statusCode: number = 422,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'GuardrailError';
  }
}

export function isDishAllowedForDiet(dish: Dish, diet: Diet): boolean {
  switch (diet) {
    case 'jain':
      return dish.jainFriendly && dish.vegType === 'veg';
    case 'veg':
      return dish.vegType === 'veg';
    case 'eggetarian':
      return dish.vegType === 'veg' || dish.vegType === 'egg';
    case 'nonveg':
      return true;
  }
}

export function findAllergenConflicts(
  dish: Dish,
  userAllergens: readonly string[]
): string[] {
  if (userAllergens.length === 0) return [];
  const normalizedUser = new Set(
    userAllergens.map((a) => a.trim().toLowerCase()).filter(Boolean)
  );
  const dishAllergens = new Set(
    dish.allergens.map((a) => a.trim().toLowerCase()).filter(Boolean)
  );
  // Defense in depth: an egg dish also triggers an 'egg' allergen conflict
  if (dish.vegType === 'egg') {
    dishAllergens.add('egg');
  }
  return Array.from(dishAllergens).filter((a) => normalizedUser.has(a));
}

export function evaluateDishSafety(
  dish: Dish,
  user: Pick<PublicUser, 'diet' | 'allergens'>
): { safe: boolean; dietOk: boolean; allergenConflicts: string[]; reason?: string } {
  const dietOk = isDishAllowedForDiet(dish, user.diet);
  const allergenConflicts = findAllergenConflicts(dish, user.allergens);

  if (allergenConflicts.length > 0) {
    return {
      safe: false,
      dietOk,
      allergenConflicts,
      reason: `Contains your allergen(s): ${allergenConflicts.join(', ')}`,
    };
  }
  if (!dietOk) {
    return {
      safe: false,
      dietOk,
      allergenConflicts,
      reason: `Not compatible with your ${user.diet} diet (dish is ${dish.vegType}${
        dish.jainFriendly ? ', jain-friendly' : ', not jain-friendly'
      })`,
    };
  }
  return { safe: true, dietOk: true, allergenConflicts: [] };
}

export function assertDishSafeForUser(
  dish: Dish,
  user: Pick<PublicUser, 'diet' | 'allergens'>
): void {
  const safety = evaluateDishSafety(dish, user);
  if (safety.allergenConflicts.length > 0) {
    throw new GuardrailError(
      'ALLERGEN_VIOLATION',
      `Blocked: "${dish.name}" contains your allergen(s): ${safety.allergenConflicts.join(', ')}.`,
      422,
      { dishId: dish.id, allergens: safety.allergenConflicts }
    );
  }
  if (!safety.dietOk) {
    throw new GuardrailError(
      'DIET_VIOLATION',
      `Blocked: "${dish.name}" violates your ${user.diet} diet.`,
      422,
      { dishId: dish.id, userDiet: user.diet, dishVegType: dish.vegType, jainFriendly: dish.jainFriendly }
    );
  }
}

export function assertRestaurantOpen(restaurant: Restaurant): void {
  if (!restaurant.isOpen) {
    throw new GuardrailError(
      'RESTAURANT_CLOSED',
      `Blocked: "${restaurant.name}" is currently closed and cannot accept orders.`,
      409,
      { restaurantId: restaurant.id }
    );
  }
}

export function assertSingleRestaurantCart(
  existingRestaurantId: string | null,
  newRestaurantId: string
): void {
  if (existingRestaurantId && existingRestaurantId !== newRestaurantId) {
    throw new GuardrailError(
      'MULTIPLE_RESTAURANTS',
      'Your cart already contains items from another restaurant. Clear your cart first to switch restaurants.',
      409,
      { existingRestaurantId, newRestaurantId }
    );
  }
}

export function getNextOrderStatus(
  currentStatus: string
): (typeof ORDER_LIFECYCLE)[number] | null {
  const idx = ORDER_LIFECYCLE.indexOf(
    currentStatus as (typeof ORDER_LIFECYCLE)[number]
  );
  if (idx === -1 || idx >= ORDER_LIFECYCLE.length - 1) return null;
  return ORDER_LIFECYCLE[idx + 1];
}
