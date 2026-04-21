/**
 * Event Hooks System — Audit Log Hook
 *
 * Writes event payloads to the audit_hooks_log table in Supabase.
 * Separate from the existing audit_log table (which tracks user actions).
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import type { EventType, EventPayload, HookHandler } from './types';

export class AuditLogHook implements HookHandler {
  id: string;
  eventType: EventType;

  constructor(id: string, eventType: EventType) {
    this.id = id;
    this.eventType = eventType;
  }

  async handle(payload: EventPayload): Promise<void> {
    const supabase = createServiceClient();

    const { error } = await supabase.from('audit_hooks_log').insert({
      event_type: payload.eventType,
      payload: payload.data,
      actor_id: payload.actorId ?? null,
    });

    if (error) {
      console.error(`[AuditLogHook] ${this.id}: Failed to write audit log:`, error.message);
    }
  }
}
