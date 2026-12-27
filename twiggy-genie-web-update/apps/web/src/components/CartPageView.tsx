'use client';

import {
  ShoppingBag,
  Clock,
  AlertTriangle,
  Trash2,
  Sparkles,
  Plus,
  Minus,
} from 'lucide-react';
import type { CartView } from './CartPanel';

interface CartPageViewProps {
  cart: CartView | null;
  onClearCart: () => void;
  onUpdateQty: (dishId: string, quantity: number) => void;
  onAskGenieCheckout: () => void;
  onBrowseRestaurants: () => void;
}

export function CartPageView({
  cart,
  onClearCart,
  onUpdateQty,
  onAskGenieCheckout,
  onBrowseRestaurants,
}: CartPageViewProps) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">Cart</h1>
          <p className="mt-1 text-sm text-stone-500">
            Review your items before asking Genie to preview and confirm your order.
          </p>
        </div>
        {cart && cart.items.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear cart
          </button>
        )}
      </div>

      {!cart || cart.items.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-stone-200 bg-white p-12 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <ShoppingBag className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-bold text-stone-900">Your cart is empty</h2>
          <p className="mt-1 text-sm text-stone-500">
            Ask Genie for a meal or browse restaurants to add safe dishes.
          </p>
          <div className="mt-5 flex justify-center gap-2.5">
            <button
              type="button"
              onClick={onAskGenieCheckout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              <Sparkles className="h-4 w-4" />
              Ask Genie
            </button>
            <button
              type="button"
              onClick={onBrowseRestaurants}
              className="rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
            >
              Browse restaurants
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            {cart.restaurant && (
              <div className="mb-4 flex items-center justify-between border-b border-stone-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-stone-900">
                    {cart.restaurant.name}
                  </h2>
                  <p className="mt-0.5 flex items-center gap-2 text-xs text-stone-500">
                    <span>{cart.restaurant.city}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-brand-500" />
                      {cart.restaurant.etaMinutes} min ETA
                    </span>
                  </p>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  {cart.restaurant.isOpen ? 'Open' : 'Closed'}
                </span>
              </div>
            )}

            <ul className="divide-y divide-stone-100">
              {cart.items.map((item) => (
                <li
                  key={item.dishId}
                  className="flex items-center justify-between gap-4 py-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-stone-900">{item.name}</div>
                    <div className="text-xs text-stone-500">
                      {item.vegType} · spice {item.spiceLevel}/5 · ₹{item.unitPrice} each
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center rounded-lg border border-stone-200 bg-stone-50">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.dishId, item.quantity - 1)}
                        className="p-1.5 text-stone-600 hover:text-brand-600"
                        title="Decrease quantity"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-7 text-center text-xs font-semibold text-stone-900">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.dishId, item.quantity + 1)}
                        className="p-1.5 text-stone-600 hover:text-brand-600"
                        title="Increase quantity"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="w-16 text-right text-sm font-semibold text-stone-900">
                      ₹{item.lineTotal}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-4 space-y-1.5 border-t border-stone-100 pt-4 text-sm">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Delivery fee</span>
                <span>{cart.deliveryFee === 0 ? 'FREE' : `₹${cart.deliveryFee}`}</span>
              </div>
              <div className="flex justify-between pt-2 text-base font-bold text-stone-900">
                <span>Total</span>
                <span>₹{cart.totalAmount}</span>
              </div>
            </div>

            {cart.requiresExtraConfirm && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Over ₹{cart.highValueThreshold}: Genie will ask for a second explicit
                  confirmation before placing this order.
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onAskGenieCheckout}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              <Sparkles className="h-4 w-4" />
              Preview &amp; Checkout with Genie
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
