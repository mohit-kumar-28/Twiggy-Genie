import { EventEmitter } from "node:events";
import type {
  GenieOrderUpdateEvent,
  OrderSseEventPayload
} from "@twiggy-genie/shared";

export interface PublishedOrderEvent {
  eventType: "order.status_changed" | "order.cancelled" | "order.delivered";
  userId: string;
  payload: OrderSseEventPayload;
  genieUpdate: GenieOrderUpdateEvent;
}

class OrderEventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(500);
  }

  publish(event: PublishedOrderEvent): void {
    this.emitter.emit(`order:${event.payload.orderId}`, event);
    this.emitter.emit(`user:${event.userId}`, event);
  }

  subscribeOrder(orderId: string, listener: (event: PublishedOrderEvent) => void): () => void {
    const channel = `order:${orderId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }

  subscribeUser(userId: string, listener: (event: PublishedOrderEvent) => void): () => void {
    const channel = `user:${userId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }
}

export const orderEventBus = new OrderEventBus();
