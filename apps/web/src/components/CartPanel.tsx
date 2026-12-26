'use client';

import {
  ShoppingBag,
  Clock,
  AlertTriangle,
  Trash2,
  RefreshCw,
  ArrowRight,
  XCircle,
} from 'lucide-react';

export interface CartView {
  restaurant: {
    id: string;
    name: string;
    city: string;
    isOpen: boolean;
    distanceKm: number;
    etaMinutes: number;
  } | null;
  items: Array<{
    dishId: string;
    name: string;
    vegType: string;
    spiceLevel: number;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  requiresExtraConfirm: boolean;
  highValueThreshold: number;
}

export interface OrderRecord {
  id: string;
  restaurantId: string;
  status: string;
  totalAmount: number;
  etaMinutes: number;
  deliveryAddress: string;
  items: Array<{
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
  }>;
}

const STATUS_BADGE: Record<string, string> = {
  PLACED: 'bg-blue-100 text-blue-800',
  ACCEPTED: 'bg-indigo-100 text-indigo-800',
  PREPARING: 'bg-amber-100 text-amber-800',
  OUT_FOR_DELIVERY: 'bg-purple-100 text-purple-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-red-100 text-red-800',
};

interface CartPanelProps {
  cart: CartView | null;
  orders: OrderRecord[];
  onRefresh: () => void;
  onClearCart: () => void;
  onAdvanceOrder: (orderId: string) => void;
  onCancelOrder: (orderId: string) => void;
}

export function CartPanel({
  cart,
  orders,
  onRefresh,
  onClearCart,
  onAdvanceOrder,
  onCancelOrder,
}: CartPanelProps) {
  return (
    <aside className="flex h-full flex-col gap-4 overflow-y-auto border-l border-stone-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-stone-900">
          <ShoppingBag className="h-4 w-4 text-brand-600" />
          Live Cart
        </h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRefresh}
            title="Refresh cart & orders"
            className="rounded p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          {cart && cart.items.length > 0 && (
            <button
              type="button"
              onClick={onClearCart}
              title="Clear cart"
              className="rounded p-1.5 text-stone-500 hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {!cart || cart.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-5 text-center text-xs text-stone-500">
          Your cart is empty. Ask Genie for something tasty!
        </div>
      ) : (
        <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3 text-sm">
          {cart.restaurant && (
            <div className="mb-3 border-b border-stone-200 pb-2">
              <div className="font-semibold text-stone-900">{cart.restaurant.name}</div>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-stone-500">
                <span>{cart.restaurant.city}</span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {cart.restaurant.etaMinutes} min ETA
                </span>
              </div>
            </div>
          )}

          <ul className="space-y-2">
            {cart.items.map((item) => (
              <li
                key={item.dishId}
                className="flex items-start justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-medium text-stone-900">
                    {item.quantity}× {item.name}
                  </div>
                  <div className="text-[11px] text-stone-500">
                    {item.vegType} · spice {item.spiceLevel}/5
                  </div>
                </div>
                <span className="font-medium text-stone-800">₹{item.lineTotal}</span>
              </li>
            ))}
          </ul>

          <div className="mt-3 space-y-1 border-t border-stone-200 pt-2 text-xs">
            <div className="flex justify-between text-stone-600">
              <span>Subtotal</span>
              <span>₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between text-stone-600">
              <span>Delivery fee</span>
              <span>{cart.deliveryFee === 0 ? 'FREE' : `₹${cart.deliveryFee}`}</span>
            </div>
            <div className="flex justify-between pt-1 text-sm font-semibold text-stone-900">
              <span>Total</span>
              <span>₹{cart.totalAmount}</span>
            </div>
          </div>

          {cart.requiresExtraConfirm && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                Over ₹{cart.highValueThreshold}: Genie will ask for a second explicit
                confirmation before placing this order.
              </span>
            </div>
          )}
        </div>
      )}

      <div className="mt-2 border-t border-stone-200 pt-4">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
          Orders ({orders.length})
        </h3>
        {orders.length === 0 ? (
          <p className="text-xs text-stone-400">No orders placed yet.</p>
        ) : (
          <div className="space-y-2.5">
            {orders.map((order) => {
              const badge = STATUS_BADGE[order.status] ?? 'bg-stone-100 text-stone-700';
              const canAdvance =
                order.status !== 'DELIVERED' && order.status !== 'CANCELLED';
              const canCancel =
                order.status === 'PLACED' || order.status === 'ACCEPTED';

              return (
                <div
                  key={order.id}
                  className="rounded-xl border border-stone-200 bg-white p-3 text-xs shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-stone-500">
                      #{order.id.slice(0, 8)}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge}`}>
                      {order.status}
                    </span>
                  </div>
                  <div className="mt-1.5 font-medium text-stone-800">
                    ₹{order.totalAmount} · {order.etaMinutes} min ETA
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500">
                    {order.items.map((i) => `${i.quantity}× ${i.dishName}`).join(', ')}
                  </div>
                  {(canAdvance || canCancel) && (
                    <div className="mt-2.5 flex items-center gap-2">
                      {canAdvance && (
                        <button
                          type="button"
                          onClick={() => onAdvanceOrder(order.id)}
                          className="flex items-center gap-1 rounded-md bg-stone-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-stone-700"
                        >
                          Simulate Next
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => onCancelOrder(order.id)}
                          className="flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                        >
                          <XCircle className="h-3 w-3" />
                          Cancel
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
