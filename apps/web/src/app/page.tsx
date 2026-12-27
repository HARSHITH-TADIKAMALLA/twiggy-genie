'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useChat } from 'ai/react';
import { Send, Utensils, LogOut, Sparkles } from 'lucide-react';
import { CartPanel, type CartView, type OrderRecord } from '@/components/CartPanel';
import { ProfileSetup, type AuthSession } from '@/components/ProfileSetup';
import { ToolCallTrace } from '@/components/ToolCallTrace';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const SUGGESTIONS = [
  'Order something spicy under ₹300 that arrives in 30 minutes',
  'Show me top-rated restaurants near me',
  'Preview my cart',
];

function GenieWorkspace({
  session,
  onSignOut,
}: {
  session: AuthSession;
  onSignOut: () => void;
}) {
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const refreshState = useCallback(async () => {
    try {
      const [cartRes, ordersRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/cart`, {
          headers: { Authorization: `Bearer ${session.token}` },
        }),
        fetch(`${API_BASE_URL}/api/orders`, {
          headers: { Authorization: `Bearer ${session.token}` },
        }),
      ]);
      if (cartRes.ok) {
        const data = await cartRes.json();
        setCart(data.cart);
      }
      if (ordersRes.ok) {
        const data = await ordersRes.json();
        setOrders(data.orders);
      }
    } catch {
      // ignore transient network errors
    }
  }, [session.token]);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  const { messages, input, handleInputChange, handleSubmit, isLoading, append, error } =
    useChat({
      api: '/api/chat',
      headers: {
        Authorization: `Bearer ${session.token}`,
      },
      body: {
        profile: {
          city: session.user.city,
          diet: session.user.diet,
          allergens: session.user.allergens,
          defaultBudget: session.user.defaultBudget,
        },
      },
      onFinish: () => {
        void refreshState();
      },
    });

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, isLoading]);

  const clearCart = async () => {
    await fetch(`${API_BASE_URL}/api/cart`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${session.token}` },
    });
    await refreshState();
  };

  const advanceOrder = async (orderId: string) => {
    await fetch(`${API_BASE_URL}/api/orders/${orderId}/advance`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}` },
    });
    await refreshState();
  };

  const cancelOrder = async (orderId: string) => {
    await fetch(`${API_BASE_URL}/api/orders/${orderId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}` },
    });
    await refreshState();
  };

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-stone-200 bg-white px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Utensils className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-stone-900">Twiggy Genie</div>
            <div className="text-[11px] text-stone-500">
              {session.user.city} · {session.user.diet}
              {session.user.allergens.length > 0
                ? ` · no ${session.user.allergens.join(', ')}`
                : ''}{' '}
              · ₹{session.user.defaultBudget} budget
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          Switch Profile
        </button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_340px]">
        <main className="flex min-h-0 flex-col bg-stone-50">
          <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4">
            {messages.length === 0 && (
              <div className="mx-auto mt-12 max-w-lg text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-brand-600">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="mt-3 text-base font-semibold text-stone-900">
                  What are you craving today?
                </h2>
                <p className="mt-1 text-xs text-stone-500">
                  Every tool call runs through Twiggy MCP guardrails for your{' '}
                  {session.user.diet} profile.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void append({ role: 'user', content: s })}
                      className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs text-stone-700 hover:border-brand-300 hover:bg-brand-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                    m.role === 'user'
                      ? 'bg-brand-600 text-white'
                      : 'border border-stone-200 bg-white text-stone-800'
                  }`}
                >
                  {m.role === 'assistant' && m.toolInvocations && (
                    <ToolCallTrace
                      invocations={m.toolInvocations as any}
                    />
                  )}
                  <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-stone-200 bg-white px-4 py-2.5 text-xs text-stone-500 shadow-sm">
                  Genie is checking Twiggy MCP tools...
                </div>
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
                {error.message}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="border-t border-stone-200 bg-white p-3"
          >
            <div className="mx-auto flex max-w-3xl items-center gap-2">
              <input
                value={input}
                onChange={handleInputChange}
                placeholder='Try: "order something spicy under ₹300" or "make it two"'
                className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </main>

        <CartPanel
          cart={cart}
          orders={orders}
          onRefresh={() => void refreshState()}
          onClearCart={() => void clearCart()}
          onAdvanceOrder={(id) => void advanceOrder(id)}
          onCancelOrder={(id) => void cancelOrder(id)}
        />
      </div>
    </div>
  );
}

export default function HomePage() {
  const [session, setSession] = useState<AuthSession | null>(null);

  if (!session) {
    return (
      <ProfileSetup
        apiBaseUrl={API_BASE_URL}
        onAuthenticated={(s) => setSession(s)}
      />
    );
  }

  return <GenieWorkspace session={session} onSignOut={() => setSession(null)} />;
}
