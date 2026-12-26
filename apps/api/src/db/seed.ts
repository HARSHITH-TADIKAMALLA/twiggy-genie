import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import { z } from 'zod';
import { createDb } from './index.js';
import { dishes, restaurants } from './schema.js';
import { dishSeedSchema, restaurantSeedSchema } from '../lib/schemas.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../../data/twiggy_genie_v1');

async function seed() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run db:seed');
  }

  const rawRestaurants = JSON.parse(
    await readFile(path.join(DATA_DIR, 'restaurants.json'), 'utf8')
  );
  const rawDishes = JSON.parse(
    await readFile(path.join(DATA_DIR, 'dishes.json'), 'utf8')
  );

  const parsedRestaurants = z.array(restaurantSeedSchema).parse(rawRestaurants);
  const parsedDishes = z.array(dishSeedSchema).parse(rawDishes);

  const { pool, db } = createDb(databaseUrl);

  try {
    console.log(`Seeding ${parsedRestaurants.length} restaurants...`);
    await db
      .insert(restaurants)
      .values(
        parsedRestaurants.map((r) => ({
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
        }))
      )
      .onConflictDoNothing({ target: restaurants.id });

    console.log(`Seeding ${parsedDishes.length} dishes...`);
    const BATCH_SIZE = 250;
    for (let i = 0; i < parsedDishes.length; i += BATCH_SIZE) {
      const batch = parsedDishes.slice(i, i + BATCH_SIZE);
      await db
        .insert(dishes)
        .values(
          batch.map((d) => ({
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
          }))
        )
        .onConflictDoNothing({ target: dishes.id });
    }

    console.log('Seed complete.');
  } finally {
    await pool.end();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
