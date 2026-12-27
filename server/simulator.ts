import { EventEmitter } from 'events';
import { ORDER_LIFECYCLE, ORDER_STEP_MS } from './config.js';
import { db } from './db.js';
import type { Order, OrderStatus } from './types.js';

const STAGE_NOTES: Record<OrderStatus, string> = {
  PLACED: 'Order placed and sent to the restaurant.',
  ACCEPTED: 'Restaurant accepted your order.',
  PREPARING: 'Chef is freshly preparing your meal.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way!',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Order was cancelled.',
};

class OrderSimulator extends EventEmitter {
  private timers: Map<string, NodeJS.Timeout> = new Map();

  public start(orderId: string, stepMs: number = ORDER_STEP_MS): void {
    this.stop(orderId);
    if (process.env.DISABLE_ORDER_SIMULATOR === '1') return;

    const scheduleNext = () => {
      const timer = setTimeout(() => {
        const order = db.getOrder(orderId);
        if (!order || order.status === 'DELIVERED' || order.status === 'CANCELLED') {
          this.stop(orderId);
          return;
        }
        const advanced = this.advanceOrder(orderId);
        if (advanced && advanced.status !== 'DELIVERED' && advanced.status !== 'CANCELLED') {
          scheduleNext();
        } else {
          this.stop(orderId);
        }
      }, stepMs);
      timer.unref?.();
      this.timers.set(orderId, timer);
    };

    scheduleNext();
  }

  public stop(orderId: string): void {
    const existing = this.timers.get(orderId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(orderId);
    }
  }

  public advanceOrder(orderId: string): Order | null {
    const order = db.getOrder(orderId);
    if (!order || order.status === 'DELIVERED' || order.status === 'CANCELLED') {
      return order || null;
    }
    const idx = ORDER_LIFECYCLE.indexOf(order.status);
    if (idx === -1 || idx >= ORDER_LIFECYCLE.length - 1) {
      return order;
    }
    const nextStatus = ORDER_LIFECYCLE[idx + 1];
    const now = new Date().toISOString();
    order.status = nextStatus;
    order.updated_at = now;
    if (nextStatus === 'OUT_FOR_DELIVERY') {
      order.eta_minutes = Math.max(5, Math.round(order.eta_minutes * 0.35));
    } else if (nextStatus === 'DELIVERED') {
      order.eta_minutes = 0;
    }
    order.timeline.push({
      status: nextStatus,
      timestamp: now,
      note: STAGE_NOTES[nextStatus],
    });
    db.saveOrder(order);
    this.emit(`order:${orderId}`, order);
    this.emit(`user:${order.user_id}`, order);
    return order;
  }

  public notifyCancel(order: Order): void {
    this.stop(order.order_id);
    this.emit(`order:${order.order_id}`, order);
    this.emit(`user:${order.user_id}`, order);
  }

  public notifyCreated(order: Order): void {
    this.emit(`order:${order.order_id}`, order);
    this.emit(`user:${order.user_id}`, order);
  }
}

export const orderSimulator = new OrderSimulator();
orderSimulator.setMaxListeners(200);
