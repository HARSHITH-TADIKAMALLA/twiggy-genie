'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useChat } from 'ai/react';
import {
  Send,
  Utensils,
  Sparkles,
  Store,
  ShoppingBag,
  ClipboardList,
  Volume2,
  VolumeX,
  RotateCcw,
  Square,
  User,
  Clock,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import type { CartView, OrderRecord } from '@/components/CartPanel';
import { CartPageView } from '@/components/CartPageView';
import { OrdersPageView } from '@/components/OrdersPageView';
import { ProfileSetup, type AuthSession } from '@/components/ProfileSetup';
import { RestaurantsView } from '@/components/RestaurantsView';
import { ToolCallTrace } from '@/components/ToolCallTrace';

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'
).replace(/\/+$/, '');

type Tab = 'genie' | 'restaurants' | 'cart' | 'orders';

const SUGGESTIONS = [
  'Order something spicy under ₹300 that arrives in 30 minutes',
  'Show me top-rated restaurants near me',
  'Preview my cart',
];

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/[#>_~-]+/g, ' ')
    .replace(/₹/g, 'rupees ')
    .replace(/\s+/g, ' ')
    .trim();
}

function GenieWorkspace({
  session,
  onSignOut,
}: {
  session: AuthSession;
  onSignOut: () => void;
}) {
  const [activeTab, setActiveTab] = useState<Tab>('genie');
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
  }, []);

  const speakText = useCallback(
    (messageId: string, rawText: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const cleaned = stripMarkdownForSpeech(rawText);
      if (!cleaned) return;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.lang = 'en-IN';
      utterance.rate = 1.0;
      utterance.onstart = () => setSpeakingMessageId(messageId);
      utterance.onend = () => setSpeakingMessageId(null);
      utterance.onerror = () => setSpeakingMessageId(null);
      window.speechSynthesis.speak(utterance);
    },
    []
  );

  useEffect(() => {
    return () => stopSpeaking();
  }, [stopSpeaking]);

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

  const {
    messages,
    setMessages,
    input,
    handleInputChange,
    handleSubmit,
    isLoading,
    append,
    error,
  } = useChat({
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
    onFinish: (message) => {
      void refreshState();
      if (autoSpeak && message.role === 'assistant' && message.content) {
        speakText(message.id, message.content);
      }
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

  const updateCartQty = async (dishId: string, quantity: number) => {
    if (quantity <= 0) {
      await fetch(`${API_BASE_URL}/api/cart/items/${dishId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.token}` },
      });
    } else {
      await fetch(`${API_BASE_URL}/api/cart/items/${dishId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ quantity }),
      });
    }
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

  const handleNewChat = () => {
    stopSpeaking();
    setMessages([]);
  };

  const handleAskGenieCheckout = () => {
    setActiveTab('genie');
    if (cart && cart.items.length > 0) {
      void append({ role: 'user', content: 'Preview my cart' });
    }
  };

  const cartCount = cart?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  const navItems: Array<{
    id: Tab;
    label: string;
    icon: typeof Sparkles;
    badge?: number;
  }> = [
    { id: 'genie', label: 'Genie', icon: Sparkles },
    { id: 'restaurants', label: 'Restaurants', icon: Store },
    { id: 'cart', label: 'Cart', icon: ShoppingBag, badge: cartCount > 0 ? cartCount : undefined },
    { id: 'orders', label: 'Orders', icon: ClipboardList, badge: orders.length > 0 ? orders.length : undefined },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-stone-50">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('genie')}
            className="flex items-center gap-2 text-left"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm">
              <Utensils className="h-4 w-4" />
            </div>
            <span className="text-lg font-extrabold tracking-tight text-stone-900">
              Twiggy
            </span>
          </button>

          <nav className="flex items-center gap-1 sm:gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex h-16 items-center gap-1.5 px-2.5 text-sm font-medium transition sm:px-3.5 ${
                    active
                      ? 'text-stone-900'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${active ? 'text-brand-600' : 'text-stone-400'}`}
                  />
                  <span className="hidden sm:inline">{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="ml-0.5 rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                      {item.badge}
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-brand-600" />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              onSignOut();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-stone-800"
          >
            <User className="h-3.5 w-3.5 text-brand-400" />
            <span className="hidden sm:inline">{session.user.name || 'Guest Diner'}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1">
        {activeTab === 'genie' && (
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[1fr_320px]">
            {/* Genie Chat Card */}
            <section className="flex h-[calc(100vh-6.5rem)] min-h-[520px] flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
              {/* Genie Card Header */}
              <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5">
                <div>
                  <h1 className="flex items-center gap-1.5 text-base font-bold text-stone-900">
                    <Sparkles className="h-4 w-4 text-brand-600" />
                    Genie
                  </h1>
                  <p className="text-xs text-stone-500">
                    {session.user.city} · {session.user.diet}
                    {session.user.allergens.length > 0
                      ? ` · No ${session.user.allergens.join(', ')}`
                      : ''}{' '}
                    · ₹{session.user.defaultBudget} budget
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (autoSpeak) stopSpeaking();
                      setAutoSpeak((v) => !v);
                    }}
                    title={autoSpeak ? 'Auto-read replies ON' : 'Auto-read replies OFF'}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      autoSpeak
                        ? 'border-brand-200 bg-brand-50 text-brand-700'
                        : 'border-stone-200 bg-white text-stone-500 hover:bg-stone-50'
                    }`}
                  >
                    {autoSpeak ? (
                      <Volume2 className="h-3.5 w-3.5" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden sm:inline">
                      {autoSpeak ? 'Voice on' : 'Voice off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNewChat}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">New chat</span>
                  </button>
                </div>
              </div>

              {/* Chat Messages */}
              <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
                {messages.length === 0 && (
                  <div className="mx-auto max-w-2xl space-y-4">
                    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-brand-600 to-amber-500 p-7 text-white shadow-sm">
                      <div className="relative z-10 max-w-md">
                        <p className="text-xs font-medium uppercase tracking-wide text-orange-100">
                          Safe ordering in {session.user.city}
                        </p>
                        <h2 className="mt-2 text-2xl font-bold leading-snug">
                          Tell Genie what you&apos;re craving, in English or Hinglish.
                        </h2>
                        <p className="mt-2 text-xs text-orange-50/90">
                          Every dish is checked against your {session.user.diet} diet and blocked allergens on the backend.
                        </p>
                      </div>
                      <Utensils className="pointer-events-none absolute -bottom-6 -right-4 h-36 w-36 text-white/10" />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {SUGGESTIONS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void append({ role: 'user', content: s })}
                          className="rounded-full border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-medium text-stone-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((m) => {
                  const isSpeaking = speakingMessageId === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                          m.role === 'user'
                            ? 'bg-brand-600 text-white'
                            : 'border border-stone-200 bg-stone-50 text-stone-800'
                        }`}
                      >
                        {m.role === 'assistant' && m.toolInvocations && (
                          <ToolCallTrace invocations={m.toolInvocations as any} />
                        )}
                        <div className="whitespace-pre-wrap leading-relaxed">
                          {m.content}
                        </div>
                        {m.role === 'assistant' && m.content && (
                          <div className="mt-2 flex items-center justify-end border-t border-stone-200/70 pt-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                isSpeaking
                                  ? stopSpeaking()
                                  : speakText(m.id, m.content)
                              }
                              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-stone-500 hover:bg-brand-50 hover:text-brand-700"
                            >
                              {isSpeaking ? (
                                <>
                                  <Square className="h-3 w-3 fill-brand-600 text-brand-600" />
                                  Stop
                                </>
                              ) : (
                                <>
                                  <Volume2 className="h-3 w-3 text-brand-600" />
                                  Read reply
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {isLoading && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs text-stone-500 shadow-sm">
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

              {/* Input Bar */}
              <form
                onSubmit={handleSubmit}
                className="border-t border-stone-100 bg-white p-3"
              >
                <div className="flex items-center gap-2">
                  <input
                    value={input}
                    onChange={handleInputChange}
                    placeholder="Ask Genie to find dishes, swap items, or place an order..."
                    className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isLoading || !input.trim()}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40"
                  >
                    <Send className="h-4 w-4" />
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Right Sidebar */}
            <aside className="space-y-4">
              {/* Live Cart Card */}
              <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
                    <ShoppingBag className="h-4 w-4 text-brand-600" />
                    Live cart
                  </h2>
                  {cart && cart.items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('cart')}
                      className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                    >
                      Open
                    </button>
                  )}
                </div>

                {!cart || cart.items.length === 0 ? (
                  <div className="py-8 text-center">
                    <p className="text-sm font-semibold text-stone-800">
                      Your cart is empty
                    </p>
                    <p className="mt-1 text-xs text-stone-500">
                      Ask Genie for a meal or browse restaurants to add safe dishes.
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {cart.restaurant && (
                      <div className="flex items-center justify-between text-xs text-stone-500">
                        <span className="font-semibold text-stone-800">
                          {cart.restaurant.name}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-brand-500" />
                          {cart.restaurant.etaMinutes}m
                        </span>
                      </div>
                    )}
                    <ul className="space-y-1.5 border-t border-stone-100 pt-2 text-xs">
                      {cart.items.map((i) => (
                        <li key={i.dishId} className="flex justify-between gap-2">
                          <span className="truncate text-stone-700">
                            {i.quantity}× {i.name}
                          </span>
                          <span className="font-medium text-stone-900">
                            ₹{i.lineTotal}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="flex justify-between border-t border-stone-100 pt-2 text-sm font-bold text-stone-900">
                      <span>Total</span>
                      <span>₹{cart.totalAmount}</span>
                    </div>
                    {cart.requiresExtraConfirm && (
                      <div className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>Extra confirmation required above ₹{cart.highValueThreshold}.</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Active Guardrails Card */}
              <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
                    <ShieldCheck className="h-4 w-4 text-brand-600" />
                    Active guardrails
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      stopSpeaking();
                      onSignOut();
                    }}
                    className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                  >
                    Edit
                  </button>
                </div>

                <dl className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-stone-500">Diet lock</dt>
                    <dd className="font-semibold capitalize text-stone-900">
                      {session.user.diet}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-stone-500">Blocked allergens</dt>
                    <dd className="text-right font-semibold text-stone-900">
                      {session.user.allergens.length > 0
                        ? session.user.allergens.join(', ')
                        : 'None'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-stone-500">Second confirm</dt>
                    <dd className="font-semibold text-stone-900">Above ₹2,000</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-stone-500">Delivery city</dt>
                    <dd className="font-semibold text-stone-900">
                      {session.user.city}
                    </dd>
                  </div>
                </dl>
              </div>
            </aside>
          </div>
        )}

        {activeTab === 'restaurants' && (
          <RestaurantsView
            apiBaseUrl={API_BASE_URL}
            token={session.token}
            defaultCity={session.user.city}
            onCartUpdated={() => void refreshState()}
          />
        )}

        {activeTab === 'cart' && (
          <CartPageView
            cart={cart}
            onClearCart={() => void clearCart()}
            onUpdateQty={(id, qty) => void updateCartQty(id, qty)}
            onAskGenieCheckout={handleAskGenieCheckout}
            onBrowseRestaurants={() => setActiveTab('restaurants')}
          />
        )}

        {activeTab === 'orders' && (
          <OrdersPageView
            orders={orders}
            onRefresh={() => void refreshState()}
            onAdvanceOrder={(id) => void advanceOrder(id)}
            onCancelOrder={(id) => void cancelOrder(id)}
            onAskGenie={() => setActiveTab('genie')}
          />
        )}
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
