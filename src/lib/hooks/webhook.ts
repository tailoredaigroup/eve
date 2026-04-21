/**
 * Event Hooks System — Webhook Hook
 *
 * POSTs event payloads to external URLs with 5s timeout.
 * Logs failures to console (never throws).
 */

import type { EventType, EventPayload, HookHandler } from './types';

const WEBHOOK_TIMEOUT_MS = 5000;

export class WebhookHook implements HookHandler {
  id: string;
  eventType: EventType;
  private url: string;

  constructor(id: string, eventType: EventType, url: string) {
    this.id = id;
    this.eventType = eventType;
    this.url = url;
  }

  async handle(payload: EventPayload): Promise<void> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);

    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        console.error(
          `[WebhookHook] ${this.id}: POST to ${this.url} returned ${response.status}`
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        console.error(`[WebhookHook] ${this.id}: POST to ${this.url} timed out after ${WEBHOOK_TIMEOUT_MS}ms`);
      } else {
        console.error(`[WebhookHook] ${this.id}: POST to ${this.url} failed:`, err);
      }
    } finally {
      clearTimeout(timeout);
    }
  }
}
