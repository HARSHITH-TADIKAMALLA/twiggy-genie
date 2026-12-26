import { eq } from 'drizzle-orm';
import type { DbInstance } from '../db/index.js';
import { users, type User } from '../db/schema.js';
import type { Diet } from '../lib/constants.js';

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  defaultBudget: number;
  isEvalUser: boolean;
}

export interface UpdateUserProfileInput {
  name?: string;
  address?: string;
  city?: string;
  lat?: number;
  lng?: number;
  diet?: Diet;
  allergens?: string[];
  defaultBudget?: number;
}

export interface UserRepository {
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  create(input: CreateUserInput): Promise<User>;
  updateProfile(id: string, input: UpdateUserProfileInput): Promise<User | null>;
}

export function createDrizzleUserRepo(db: DbInstance): UserRepository {
  return {
    async findByEmail(email: string) {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return user ?? null;
    },

    async findById(id: string) {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, id))
        .limit(1);
      return user ?? null;
    },

    async create(input: CreateUserInput) {
      const [user] = await db
        .insert(users)
        .values({
          email: input.email,
          passwordHash: input.passwordHash,
          name: input.name,
          address: input.address,
          city: input.city,
          lat: input.lat,
          lng: input.lng,
          diet: input.diet,
          allergens: input.allergens,
          defaultBudget: input.defaultBudget,
          isEvalUser: input.isEvalUser,
        })
        .returning();
      return user;
    },

    async updateProfile(id: string, input: UpdateUserProfileInput) {
      const [updated] = await db
        .update(users)
        .set({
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
        })
        .where(eq(users.id, id))
        .returning();
      return updated ?? null;
    },
  };
}
