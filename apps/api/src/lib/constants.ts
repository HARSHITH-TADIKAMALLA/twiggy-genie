export const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export type VegType = (typeof VEG_TYPES)[number];

// Exact unique allergens observed in data/twiggy_genie_v1/dishes.json
export const KNOWN_ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const;

// Exact 6 cities observed in data/twiggy_genie_v1/restaurants.json
export const CITIES = [
  'Bengaluru',
  'Chennai',
  'Delhi',
  'Hyderabad',
  'Mumbai',
  'Pune',
] as const;
export type City = (typeof CITIES)[number];

// Default city center coordinates for ETA calculation when user hasn't set lat/lng
export const CITY_COORDS: Record<City, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export function normalizeCityCoords(city: string): { lat: number; lng: number } {
  const match = CITIES.find((c) => c.toLowerCase() === city.trim().toLowerCase());
  return match ? CITY_COORDS[match] : CITY_COORDS.Bengaluru;
}
