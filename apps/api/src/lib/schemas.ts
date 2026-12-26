import { z } from 'zod';
import { DIETS, VEG_TYPES } from './constants.js';

export const dietSchema = z.enum(DIETS);
export const vegTypeSchema = z.enum(VEG_TYPES);

// Dataset validation schemas (matches real JSON files, including spice_level 0..5)
export const restaurantSeedSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

export const dishSeedSchema = z.object({
  id: z.string().min(1),
  restaurant_id: z.string().min(1),
  name: z.string().min(1),
  veg_type: vegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  price: z.number().int().nonnegative(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});

const allergenListSchema = z
  .array(z.string().trim().toLowerCase().min(1))
  .default([])
  .transform((items) => Array.from(new Set(items)));

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(100),
  address: z.string().trim().max(300).default(''),
  city: z.string().trim().min(1).max(60).default('Bengaluru'),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: dietSchema.default('veg'),
  allergens: allergenListSchema,
  defaultBudget: z.number().int().positive().max(100000).default(500),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    address: z.string().trim().max(300).optional(),
    city: z.string().trim().min(1).max(60).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    diet: dietSchema.optional(),
    allergens: z
      .array(z.string().trim().toLowerCase().min(1))
      .transform((items) => Array.from(new Set(items)))
      .optional(),
    defaultBudget: z.number().int().positive().max(100000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one profile field must be provided',
  });

// Exact contract from brief: POST /api/eval/token
export const evalTokenSchema = z.object({
  diet: dietSchema,
  allergens: allergenListSchema,
  city: z.string().trim().min(1).max(60),
  budget: z.number().int().positive().max(100000).default(500),
});
