'use client';

import { ArrowRight, XCircle, ClipboardList, Clock, RefreshCw } from 'lucide-react';
import type { OrderRecord } from './CartPanel';

const STATUS_BADGE: Record<string, string> = {
  PLACED: 'bg-blue-100 text-blue-800',
  ACCEPTED: 'bg-indigo-100 text-indigo-800',
  PREPARING: 'bg-amber-100 text-amber-800',
  OUT_FOR_DELIVERY: 'bg-purple-100 text-purple-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-red-100 text-red-800',
};

interface OrdersPageViewProps {
  orders: OrderRecord[];
  onRefresh: () => void;
  onAdvanceOrder: (orderId: string) => void;
  onCancelOrder: (orderId: string) => void;
  onAskGenie: () => void;
}

export function OrdersPageView({
  orders,
  onRefresh,
  onAdvanceOrder,
  onCancelOrder,
  onAskGenie,
}: OrdersPageViewProps) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">Orders</h1>
          <p className="mt-1 text-sm text-stone-500">
            Track live delivery stages from placement to doorstep, or cancel before preparation.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-stone-200 bg-white p-14 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <ClipboardList className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-bold text-stone-900">No orders yet</h2>
          <p className="mt-1 text-sm text-stone-500">
            Ask Genie to place your first meal and watch live delivery stages update here.
          </p>
          <button
            type="button"
            onClick={onAskGenie}
            className="mt-5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
          >
            Order with Genie
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {orders.map((order) => {
            const badge = STATUS_BADGE[order.status] ?? 'bg-stone-100 text-stone-700';
            const canAdvance =
              order.status !== 'DELIVERED' && order.status !== 'CANCELLED';
            const canCancel =
              order.status === 'PLACED' || order.status === 'ACCEPTED';

            return (
              <div
                key={order.id}
                className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-semibold text-stone-500">
                      #{order.id.slice(0, 8)}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge}`}
                    >
                      {order.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-sm font-bold text-stone-900">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-stone-500">
                      <Clock className="h-3.5 w-3.5 text-brand-500" />
                      {order.etaMinutes} min ETA
                    </span>
                    <span>₹{order.totalAmount}</span>
                  </div>
                </div>

                <div className="mt-3 text-sm text-stone-700">
                  {order.items.map((i) => `${i.quantity}× ${i.dishName}`).join(', ')}
                </div>

                {order.deliveryAddress && (
                  <p className="mt-1 text-xs text-stone-500">
                    Deliver to: {order.deliveryAddress}
                  </p>
                )}

                {(canAdvance || canCancel) && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
                    {canAdvance && (
                      <button
                        type="button"
                        onClick={() => onAdvanceOrder(order.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                      >
                        Simulate Next Stage
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => onCancelOrder(order.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel Order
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
  );
}
