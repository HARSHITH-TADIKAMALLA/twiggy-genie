'use client';

import { useState } from 'react';
import { Utensils, ShieldCheck } from 'lucide-react';

const CITIES = ['Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai', 'Pune'];
const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
const ALLERGENS = ['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut'];

export interface AuthSession {
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
    city: string;
    diet: string;
    allergens: string[];
    defaultBudget: number;
  };
}

export function ProfileSetup({
  apiBaseUrl,
  onAuthenticated,
}: {
  apiBaseUrl: string;
  onAuthenticated: (session: AuthSession) => void;
}) {
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState<(typeof DIETS)[number]>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState(500);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  async function startDemo() {
    setLoading(true);
    setError(null);
    try {
      const tokenRes = await fetch(`${apiBaseUrl}/api/eval/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ diet, allergens, city, budget }),
      });
      if (!tokenRes.ok) {
        const body = await tokenRes.json().catch(() => ({}));
        throw new Error(body.error || 'Could not create session');
      }
      const { token } = await tokenRes.json();

      const profileRes = await fetch(`${apiBaseUrl}/api/profile`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!profileRes.ok) throw new Error('Could not load user profile');
      const { user } = await profileRes.json();

      onAuthenticated({ token, user });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-orange-50 via-stone-50 to-amber-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Utensils className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-stone-900">Twiggy Genie</h1>
            <p className="text-xs text-stone-500">
              AI food ordering backed by hard MCP guardrails
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-stone-700">
              City
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-sm focus:border-brand-500 focus:outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-stone-700">
              Diet
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as (typeof DIETS)[number])}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-sm focus:border-brand-500 focus:outline-none"
              >
                {DIETS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-xs font-medium text-stone-700">
            Default Budget (₹)
            <input
              type="number"
              min={100}
              max={10000}
              step={50}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value) || 500)}
              className="mt-1 w-full rounded-lg border border-stone-300 px-2.5 py-2 text-sm focus:border-brand-500 focus:outline-none"
            />
          </label>

          <div>
            <span className="block text-xs font-medium text-stone-700">
              Allergens (hard-blocked in backend)
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? 'border-red-300 bg-red-50 text-red-700'
                        : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    {a}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={startDemo}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            {loading ? 'Starting safe session...' : 'Start Ordering with Genie'}
          </button>
        </div>
      </div>
    </div>
  );
}
