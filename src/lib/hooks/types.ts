/**
 * Event Hooks System — Types
 *
 * Defines event types and handler interfaces for the hooks system.
 * Sits ON TOP of existing PostgreSQL event sourcing (does not replace triggers).
 */

export type EventType =
  | 'orchestrator:complete'
  | 'engine:route'
  | 'alert:error'
  | 'alert:compliance'
  | 'contact:updated'
  | 'digest:generated'
  | 'nat:conversation'
  | 'boot:complete';

export interface EventPayload {
  eventType: EventType;
  timestamp: string;
  actorId?: string;
  data: Record<string, unknown>;
}

export interface HookHandler {
  id: string;
  eventType: EventType;
  handle(payload: EventPayload): Promise<void>;
}
