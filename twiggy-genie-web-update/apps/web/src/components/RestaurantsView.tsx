'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Search,
  Star,
  Clock,
  Utensils,
  ShieldCheck,
  ShieldAlert,
  Plus,
  X,
  Flame,
  Loader2,
} from 'lucide-react';

const CITIES = ['All', 'Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai', 'Pune'];
const CUISINES = [
  'All',
  'Biryani',
  'Chinese',
  'Desserts',
  'Healthy',
  'North Indian',
  'Seafood',
  'South Indian',
  'Street Food',
];

const CUISINE_GRADIENT: Record<string, string> = {
  Biryani: 'from-orange-500 via-amber-500 to-orange-600',
  Chinese: 'from-red-500 via-orange-500 to-amber-500',
  Desserts: 'from-amber-400 via-orange-400 to-rose-400',
  Healthy: 'from-emerald-500 via-teal-500 to-orange-400',
  'North Indian': 'from-orange-600 via-amber-600 to-red-500',
  Seafood: 'from-cyan-600 via-teal-500 to-orange-400',
  'South Indian': 'from-amber-500 via-orange-500 to-yellow-500',
  'Street Food': 'from-orange-500 via-red-500 to-amber-500',
};

export interface RestaurantItem {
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

interface MenuDish {
  id: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  etaMinutes: number;
  rating: number;
  isSafe: boolean;
  dietOk: boolean;
  allergenConflicts: string[];
  unsafeReason: string | null;
}

interface RestaurantsViewProps {
  apiBaseUrl: string;
  token: string;
  defaultCity: string;
  onCartUpdated: () => void;
}

export function RestaurantsView({
  apiBaseUrl,
  token,
  defaultCity,
  onCartUpdated,
}: RestaurantsViewProps) {
  const [city, setCity] = useState(defaultCity);
  const [cuisine, setCuisine] = useState('All');
  const [query, setQuery] = useState('');
  const [openOnly, setOpenOnly] = useState(true);
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<RestaurantItem | null>(null);
  const [menuDishes, setMenuDishes] = useState<MenuDish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fetchRestaurants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (city !== 'All') params.set('city', city);
      if (cuisine !== 'All') params.set('cuisine', cuisine);
      if (query.trim()) params.set('q', query.trim());
      if (!openOnly) params.set('includeClosed', 'true');

      const res = await fetch(`${apiBaseUrl}/api/restaurants?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not load restaurants');
      }
      const data = await res.json();
      setRestaurants(data.restaurants ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load restaurants');
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, token, city, cuisine, query, openOnly]);

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchRestaurants();
    }, 200);
    return () => clearTimeout(t);
  }, [fetchRestaurants]);

  const openMenu = async (r: RestaurantItem) => {
    setSelected(r);
    setMenuLoading(true);
    setMenuError(null);
    setToast(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/restaurants/${r.id}/menu`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not load menu');
      }
      const data = await res.json();
      setMenuDishes(data.dishes ?? []);
    } catch (err) {
      setMenuError(err instanceof Error ? err.message : 'Failed to load menu');
    } finally {
      setMenuLoading(false);
    }
  };

  const addToCart = async (dish: MenuDish) => {
    setAddingDishId(dish.id);
    setToast(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/cart/items`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dishId: dish.id, quantity: 1 }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not add dish');
      }
      onCartUpdated();
      setToast({ type: 'ok', text: `Added ${dish.name} to your cart.` });
    } catch (err) {
      setToast({
        type: 'err',
        text: err instanceof Error ? err.message : 'Blocked by guardrails',
      });
    } finally {
      setAddingDishId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">
            Restaurants
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            120 seeded partners across 6 cities. ETAs include prep time and distance-based travel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurant or dish"
              className="w-52 rounded-xl border border-stone-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none"
            />
          </div>

          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700 focus:border-brand-500 focus:outline-none"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700 focus:border-brand-500 focus:outline-none"
          >
            {CUISINES.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All cuisines' : c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOpenOnly((v) => !v)}
            className={`rounded-xl border px-3 py-2 text-sm font-medium transition ${
              openOnly
                ? 'border-brand-600 bg-brand-600 text-white'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            Open now
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-12 flex items-center justify-center gap-2 text-sm text-stone-500">
          <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
          Loading restaurants...
        </div>
      ) : restaurants.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-stone-700">No restaurants match these filters.</p>
          <p className="mt-1 text-xs text-stone-500">
            Try switching city, clearing search, or turning off &ldquo;Open now&rdquo;.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {restaurants.map((r) => {
            const grad =
              CUISINE_GRADIENT[r.cuisine] ?? 'from-orange-500 via-amber-500 to-orange-600';
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => void openMenu(r)}
                className="group overflow-hidden rounded-2xl border border-stone-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md"
              >
                <div
                  className={`relative flex h-36 items-end justify-between bg-gradient-to-br ${grad} p-4`}
                >
                  <span className="rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-stone-800 backdrop-blur">
                    {r.cuisine}
                  </span>
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur">
                    <Utensils className="h-5 w-5" />
                  </span>
                </div>

                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-stone-900 group-hover:text-brand-700">
                      {r.name}
                    </h3>
                    <span className="flex shrink-0 items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                      <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                      {r.rating.toFixed(1)}
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-stone-500">
                    {r.city} · {r.etaMinutes} min · {'₹'.repeat(Math.max(1, r.priceBand))}
                  </p>

                  <p className="mt-2 line-clamp-2 text-xs text-stone-600">
                    {r.description}
                  </p>

                  <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-2.5 text-xs">
                    <span
                      className={`font-medium ${
                        r.isOpen ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {r.isOpen ? `Open · ${r.openHours}` : `Closed · ${r.openHours}`}
                    </span>
                    <span className="text-stone-500">
                      {r.matchingDishCount} safe dishes
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          onClick={() => setSelected(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-stone-200 px-5 py-4">
              <div>
                <h2 className="text-lg font-bold text-stone-900">{selected.name}</h2>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                  <span>{selected.cuisine}</span>
                  <span>·</span>
                  <span>{selected.city}</span>
                  <span>·</span>
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {selected.etaMinutes} min
                  </span>
                  <span>·</span>
                  <span className={selected.isOpen ? 'text-emerald-700 font-medium' : 'text-red-600 font-medium'}>
                    {selected.isOpen ? 'Open' : 'Closed'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {toast && (
              <div
                className={`mx-5 mt-3 rounded-xl border px-3 py-2 text-xs font-medium ${
                  toast.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {toast.text}
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {menuLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-sm text-stone-500">
                  <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
                  Loading menu...
                </div>
              ) : menuError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
                  {menuError}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {menuDishes.map((dish) => (
                    <div
                      key={dish.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
                        dish.isSafe
                          ? 'border-stone-200 bg-white'
                          : 'border-red-100 bg-red-50/40'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-stone-900">
                            {dish.name}
                          </span>
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-stone-600">
                            {dish.vegType}
                          </span>
                          {dish.jainFriendly && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                              Jain
                            </span>
                          )}
                          {dish.isSafe ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-700">
                              <ShieldCheck className="h-3 w-3" /> Safe
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-red-700">
                              <ShieldAlert className="h-3 w-3" /> Blocked
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                          <span className="font-semibold text-stone-800">₹{dish.price}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5">
                            <Flame className="h-3 w-3 text-brand-500" />
                            {dish.spiceLevel}/5
                          </span>
                          <span>·</span>
                          <span>{dish.etaMinutes} min</span>
                          {dish.allergens.length > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-[11px] text-amber-700">
                                Contains: {dish.allergens.join(', ')}
                              </span>
                            </>
                          )}
                        </div>

                        {!dish.isSafe && dish.unsafeReason && (
                          <p className="mt-1 text-[11px] text-red-600">
                            {dish.unsafeReason}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!selected.isOpen || !dish.isSafe || addingDishId === dish.id}
                        onClick={() => void addToCart(dish)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-brand-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
                      >
                        {addingDishId === dish.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        Add
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
