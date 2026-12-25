import { EventEmitter } from "node:events";

export type GroupSseEventType =
  | "group.snapshot"
  | "group.member_joined"
  | "group.member_left"
  | "group.member_removed"
  | "group.item_added"
  | "group.item_updated"
  | "group.item_removed"
  | "group.member_ready"
  | "group.budget_updated"
  | "group.locked"
  | "group.unlocked"
  | "group.order_placed"
  | "group.cancelled"
  | "group.expired";

export interface PublishedGroupEvent {
  groupOrderId: string;
  eventType: GroupSseEventType;
  eventSequence: number;
  removedUserId?: string;
  payload: Record<string, unknown>;
}

class GroupEventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(500);
  }

  publish(event: PublishedGroupEvent): void {
    this.emitter.emit(`group:${event.groupOrderId}`, event);
  }

  subscribe(groupOrderId: string, listener: (event: PublishedGroupEvent) => void): () => void {
    const channel = `group:${groupOrderId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }
}

export const groupEventBus = new GroupEventBus();
