import React from 'react';
import { Bike, Check, ChefHat, Clock, FastForward, PackageCheck, XCircle } from 'lucide-react';
import type { Order, OrderStatus } from '../types';

const STAGES: Array<{ key: OrderStatus; label: string; icon: React.ReactNode }> = [
  { key: 'PLACED', label: 'Placed', icon: <Clock className="w-3.5 h-3.5" /> },
  { key: 'ACCEPTED', label: 'Accepted', icon: <Check className="w-3.5 h-3.5" /> },
  { key: 'PREPARING', label: 'Preparing', icon: <ChefHat className="w-3.5 h-3.5" /> },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way', icon: <Bike className="w-3.5 h-3.5" /> },
  { key: 'DELIVERED', label: 'Delivered', icon: <PackageCheck className="w-3.5 h-3.5" /> },
];

interface Props {
  order: Order;
  compact?: boolean;
  onCancel?: (orderId: string) => void;
  onAdvance?: (orderId: string) => void;
}

export const OrderTrackerCard: React.FC<Props> = ({ order, compact, onCancel, onAdvance }) => {
  const isCancelled = order.status === 'CANCELLED';
  const isDelivered = order.status === 'DELIVERED';
  const currentIdx = STAGES.findIndex((s) => s.key === order.status);
  const canCancel = ['PLACED', 'ACCEPTED', 'PREPARING'].includes(order.status);

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-slate-900">{order.order_id}</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                isCancelled
                  ? 'bg-red-100 text-red-700'
                  : isDelivered
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-twiggy-100 text-twiggy-700'
              }`}
            >
              {order.status.replace(/_/g, ' ')}
            </span>
          </div>
          <p className="text-sm font-semibold text-slate-800 mt-0.5">{order.restaurant_name}</p>
          <p className="text-xs text-slate-500">
            ₹{order.total} · {order.items.reduce((s, i) => s + i.quantity, 0)} item(s)
            {!isCancelled && !isDelivered && order.eta_minutes > 0 ? ` · ETA ~${order.eta_minutes}m` : ''}
          </p>
        </div>
        {!isCancelled && !isDelivered && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Live SSE
          </span>
        )}
      </div>

      {isCancelled ? (
        <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 px-3 py-2 text-xs text-red-700">
          <XCircle className="w-4 h-4 shrink-0" />
          Order was cancelled.
        </div>
      ) : (
        <div className="relative flex items-center justify-between my-3">
          <div className="absolute left-0 right-0 top-3.5 h-0.5 bg-slate-200" />
          <div
            className="absolute left-0 top-3.5 h-0.5 bg-twiggy-500 transition-all duration-500"
            style={{ width: `${Math.max(0, (currentIdx / (STAGES.length - 1)) * 100)}%` }}
          />
          {STAGES.map((stage, idx) => {
            const done = idx <= currentIdx;
            const active = idx === currentIdx;
            return (
              <div key={stage.key} className="relative z-10 flex flex-col items-center">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center border-2 transition-all ${
                    active
                      ? 'bg-twiggy-500 border-twiggy-500 text-white scale-110 shadow-md'
                      : done
                      ? 'bg-emerald-500 border-emerald-500 text-white'
                      : 'bg-white border-slate-200 text-slate-300'
                  }`}
                >
                  {stage.icon}
                </div>
                {!compact && (
                  <span className={`mt-1 text-[10px] font-semibold ${done ? 'text-slate-700' : 'text-slate-400'}`}>
                    {stage.label}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!compact && order.timeline.length > 0 && (
        <div className="mt-3 pt-2 border-t border-slate-100 space-y-1">
          {order.timeline.slice(-3).reverse().map((entry, idx) => (
            <div key={idx} className="flex items-center justify-between text-[11px] text-slate-500">
              <span>{entry.note}</span>
              <span className="shrink-0 ml-2 font-mono text-[10px]">
                {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </div>
          ))}
        </div>
      )}

      {!isCancelled && !isDelivered && (onAdvance || (canCancel && onCancel)) && (
        <div className="mt-3 flex gap-2">
          {onAdvance && (
            <button
              type="button"
              onClick={() => onAdvance(order.order_id)}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 text-white py-1.5 text-xs font-semibold hover:bg-slate-800 transition"
            >
              <FastForward className="w-3.5 h-3.5" />
              Next Stage
            </button>
          )}
          {canCancel && onCancel && (
            <button
              type="button"
              onClick={() => onCancel(order.order_id)}
              className="px-3 rounded-lg border border-red-200 bg-red-50 text-red-700 py-1.5 text-xs font-semibold hover:bg-red-100 transition"
            >
              Cancel
            </button>
          )}
        </div>
      )}
    </div>
  );
};
