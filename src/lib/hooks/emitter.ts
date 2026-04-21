/**
 * Event Hooks System — Emitter
 *
 * Singleton event emitter. Handlers run async with try/catch
 * so a failing hook never crashes the caller.
 */

import type { EventType, EventPayload, HookHandler } from './types';

class EventEmitter {
  private handlers: Map<EventType, HookHandler[]> = new Map();

  register(handler: HookHandler): void {
    const existing = this.handlers.get(handler.eventType) ?? [];
    // Prevent duplicate registration
    if (existing.some((h) => h.id === handler.id)) return;
    existing.push(handler);
    this.handlers.set(handler.eventType, existing);
  }

  unregister(eventType: EventType, handlerId: string): void {
    const existing = this.handlers.get(eventType);
    if (!existing) return;
    this.handlers.set(
      eventType,
      existing.filter((h) => h.id !== handlerId)
    );
  }

  async emit(eventType: EventType, data: Record<string, unknown>, actorId?: string): Promise<void> {
    const handlers = this.handlers.get(eventType) ?? [];
    const payload: EventPayload = {
      eventType,
      timestamp: new Date().toISOString(),
      actorId,
      data,
    };

    await Promise.allSettled(
      handlers.map(async (handler) => {
        try {
          await handler.handle(payload);
        } catch (err) {
          console.error(`[EventHooks] Handler ${handler.id} failed for ${eventType}:`, err);
        }
      })
    );
  }

  getHandlers(eventType: EventType): HookHandler[] {
    return this.handlers.get(eventType) ?? [];
  }

  clearAll(): void {
    this.handlers.clear();
  }
}

// Singleton instance
let instance: EventEmitter | null = null;

export function getEmitter(): EventEmitter {
  if (!instance) {
    instance = new EventEmitter();
  }
  return instance;
}

// For testing: reset the singleton
export function resetEmitter(): void {
  instance = null;
}

export { EventEmitter };
