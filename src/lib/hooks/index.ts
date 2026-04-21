/**
 * Event Hooks System — Entry Point
 *
 * Re-exports all hook types and utilities.
 * Provides a setup function to wire default hooks.
 */

export { getEmitter, resetEmitter, EventEmitter } from './emitter';
export { AuditLogHook } from './audit-logger';
export { WebhookHook } from './webhook';
export type { EventType, EventPayload, HookHandler } from './types';

import { getEmitter } from './emitter';
import { AuditLogHook } from './audit-logger';

let initialized = false;

/**
 * Register default hooks. Safe to call multiple times (idempotent).
 */
export function initializeDefaultHooks(): void {
  if (initialized) return;
  const emitter = getEmitter();

  // Audit log hooks for key events
  emitter.register(new AuditLogHook('audit:nat:conversation', 'nat:conversation'));
  emitter.register(new AuditLogHook('audit:alert:error', 'alert:error'));
  emitter.register(new AuditLogHook('audit:alert:compliance', 'alert:compliance'));
  emitter.register(new AuditLogHook('audit:contact:updated', 'contact:updated'));
  emitter.register(new AuditLogHook('audit:digest:generated', 'digest:generated'));
  emitter.register(new AuditLogHook('audit:boot:complete', 'boot:complete'));

  initialized = true;
}

// For testing
export function resetInitialized(): void {
  initialized = false;
}
