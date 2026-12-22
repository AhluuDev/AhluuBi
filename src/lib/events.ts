import { EventEmitter } from "events";

export interface RealtimeEvent {
  type: "message:new" | "message:update" | "message:delete" | "reaction:update" | "notification:new";
  channelId?: string;
  userId?: string;
  payload: unknown;
}

const globalForBus = globalThis as unknown as {
  ahluuEventBus: EventEmitter | undefined;
};

export const eventBus = globalForBus.ahluuEventBus ?? new EventEmitter();
eventBus.setMaxListeners(200);

if (process.env.NODE_ENV !== "production") {
  globalForBus.ahluuEventBus = eventBus;
}

export function emitRealtime(event: RealtimeEvent) {
  eventBus.emit("realtime", event);
}
