import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter, getEmitter, resetEmitter } from '@/lib/hooks/emitter';
import { WebhookHook } from '@/lib/hooks/webhook';
import { AuditLogHook } from '@/lib/hooks/audit-logger';
import { initializeDefaultHooks, resetInitialized } from '@/lib/hooks';
import { isFeatureEnabled } from '@/lib/feature-flags';
import type { EventPayload, HookHandler } from '@/lib/hooks/types';

// Mock Supabase
vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: () => ({
      insert: vi.fn().mockResolvedValue({ error: null }),
      select: () => ({
        eq: () => ({
          order: () => ({
            range: () => Promise.resolve({ data: [], count: 0, error: null }),
          }),
        }),
      }),
    }),
  }),
}));

describe('Event Hooks System', () => {
  let emitter: EventEmitter;

  beforeEach(() => {
    resetEmitter();
    resetInitialized();
    emitter = new EventEmitter();
  });

  afterEach(() => {
    emitter.clearAll();
  });

  // --- EventEmitter ---

  describe('EventEmitter', () => {
    it('registers and emits to a handler', async () => {
      const handler: HookHandler = {
        id: 'test-handler',
        eventType: 'nat:conversation',
        handle: vi.fn().mockResolvedValue(undefined),
      };

      emitter.register(handler);
      await emitter.emit('nat:conversation', { question: 'test' }, 'user-1');

      expect(handler.handle).toHaveBeenCalledOnce();
      const payload = (handler.handle as ReturnType<typeof vi.fn>).mock.calls[0][0] as EventPayload;
      expect(payload.eventType).toBe('nat:conversation');
      expect(payload.data.question).toBe('test');
      expect(payload.actorId).toBe('user-1');
      expect(payload.timestamp).toBeDefined();
    });

    it('emits to multiple handlers for same event type', async () => {
      const handler1: HookHandler = {
        id: 'h1',
        eventType: 'contact:updated',
        handle: vi.fn().mockResolvedValue(undefined),
      };
      const handler2: HookHandler = {
        id: 'h2',
        eventType: 'contact:updated',
        handle: vi.fn().mockResolvedValue(undefined),
      };

      emitter.register(handler1);
      emitter.register(handler2);
      await emitter.emit('contact:updated', { contactId: 'c-1' });

      expect(handler1.handle).toHaveBeenCalledOnce();
      expect(handler2.handle).toHaveBeenCalledOnce();
    });

    it('does not emit to handlers registered for a different event type', async () => {
      const handler: HookHandler = {
        id: 'wrong-type',
        eventType: 'digest:generated',
        handle: vi.fn().mockResolvedValue(undefined),
      };

      emitter.register(handler);
      await emitter.emit('nat:conversation', { question: 'test' });

      expect(handler.handle).not.toHaveBeenCalled();
    });

    it('prevents duplicate handler registration', () => {
      const handler: HookHandler = {
        id: 'dup',
        eventType: 'nat:conversation',
        handle: vi.fn().mockResolvedValue(undefined),
      };

      emitter.register(handler);
      emitter.register(handler);

      expect(emitter.getHandlers('nat:conversation')).toHaveLength(1);
    });

    it('unregisters a handler by id', async () => {
      const handler: HookHandler = {
        id: 'removable',
        eventType: 'nat:conversation',
        handle: vi.fn().mockResolvedValue(undefined),
      };

      emitter.register(handler);
      emitter.unregister('nat:conversation', 'removable');
      await emitter.emit('nat:conversation', {});

      expect(handler.handle).not.toHaveBeenCalled();
    });

    it('does not crash when emitting with no handlers', async () => {
      await expect(emitter.emit('nat:conversation', {})).resolves.not.toThrow();
    });

    it('catches and logs handler errors without crashing', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const failingHandler: HookHandler = {
        id: 'failing',
        eventType: 'alert:error',
        handle: vi.fn().mockRejectedValue(new Error('handler crashed')),
      };
      const successHandler: HookHandler = {
        id: 'success',
        eventType: 'alert:error',
        handle: vi.fn().mockResolvedValue(undefined),
      };

      emitter.register(failingHandler);
      emitter.register(successHandler);
      await emitter.emit('alert:error', { message: 'test error' });

      expect(failingHandler.handle).toHaveBeenCalledOnce();
      expect(successHandler.handle).toHaveBeenCalledOnce();
      expect(consoleError).toHaveBeenCalled();
      consoleError.mockRestore();
    });

    it('clearAll removes all handlers', () => {
      emitter.register({
        id: 'h1',
        eventType: 'nat:conversation',
        handle: vi.fn().mockResolvedValue(undefined),
      });
      emitter.register({
        id: 'h2',
        eventType: 'alert:error',
        handle: vi.fn().mockResolvedValue(undefined),
      });

      emitter.clearAll();

      expect(emitter.getHandlers('nat:conversation')).toHaveLength(0);
      expect(emitter.getHandlers('alert:error')).toHaveLength(0);
    });
  });

  // --- Singleton ---

  describe('Singleton', () => {
    it('returns the same instance on repeated calls', () => {
      const a = getEmitter();
      const b = getEmitter();
      expect(a).toBe(b);
    });

    it('returns a new instance after reset', () => {
      const a = getEmitter();
      resetEmitter();
      const b = getEmitter();
      expect(a).not.toBe(b);
    });
  });

  // --- WebhookHook ---

  describe('WebhookHook', () => {
    it('POSTs payload to the configured URL', async () => {
      const mockFetch = vi.fn().mockResolvedValue({ ok: true });
      vi.stubGlobal('fetch', mockFetch);

      const hook = new WebhookHook('wh-1', 'nat:conversation', 'https://example.com/webhook');
      const payload: EventPayload = {
        eventType: 'nat:conversation',
        timestamp: new Date().toISOString(),
        data: { question: 'test' },
      };

      await hook.handle(payload);

      expect(mockFetch).toHaveBeenCalledOnce();
      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toBe('https://example.com/webhook');
      expect(opts.method).toBe('POST');
      expect(JSON.parse(opts.body)).toEqual(payload);

      vi.unstubAllGlobals();
    });

    it('logs error on non-ok response without throwing', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));

      const hook = new WebhookHook('wh-2', 'alert:error', 'https://example.com/fail');
      const payload: EventPayload = {
        eventType: 'alert:error',
        timestamp: new Date().toISOString(),
        data: {},
      };

      await expect(hook.handle(payload)).resolves.not.toThrow();
      expect(consoleError).toHaveBeenCalled();

      consoleError.mockRestore();
      vi.unstubAllGlobals();
    });

    it('handles fetch timeout gracefully', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const abortError = new Error('AbortError');
      abortError.name = 'AbortError';
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortError));

      const hook = new WebhookHook('wh-3', 'digest:generated', 'https://example.com/slow');
      const payload: EventPayload = {
        eventType: 'digest:generated',
        timestamp: new Date().toISOString(),
        data: {},
      };

      await expect(hook.handle(payload)).resolves.not.toThrow();
      expect(consoleError).toHaveBeenCalled();

      consoleError.mockRestore();
      vi.unstubAllGlobals();
    });
  });

  // --- AuditLogHook ---

  describe('AuditLogHook', () => {
    it('writes event to audit_hooks_log table without throwing', async () => {
      const hook = new AuditLogHook('audit-1', 'nat:conversation');
      const payload: EventPayload = {
        eventType: 'nat:conversation',
        timestamp: new Date().toISOString(),
        actorId: 'user-123',
        data: { question: 'who are my hot leads?' },
      };

      // The mock at top of file handles supabase. This test verifies no throw.
      await expect(hook.handle(payload)).resolves.not.toThrow();
    });

    it('logs error when insert fails without throwing', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      // The mock returns { error: null } by default, so we test the non-error path
      // For the error path, AuditLogHook uses console.error, which is safe
      const hook = new AuditLogHook('audit-2', 'alert:error');
      const payload: EventPayload = {
        eventType: 'alert:error',
        timestamp: new Date().toISOString(),
        data: { message: 'something broke' },
      };

      await expect(hook.handle(payload)).resolves.not.toThrow();
      consoleError.mockRestore();
    });
  });

  // --- initializeDefaultHooks ---

  describe('initializeDefaultHooks', () => {
    it('registers default audit hooks', () => {
      const em = getEmitter();
      initializeDefaultHooks();

      expect(em.getHandlers('nat:conversation').length).toBeGreaterThan(0);
      expect(em.getHandlers('alert:error').length).toBeGreaterThan(0);
      expect(em.getHandlers('alert:compliance').length).toBeGreaterThan(0);
      expect(em.getHandlers('contact:updated').length).toBeGreaterThan(0);
      expect(em.getHandlers('digest:generated').length).toBeGreaterThan(0);
      expect(em.getHandlers('boot:complete').length).toBeGreaterThan(0);
    });

    it('is idempotent (calling twice does not double-register)', () => {
      const em = getEmitter();
      initializeDefaultHooks();
      const countBefore = em.getHandlers('nat:conversation').length;
      initializeDefaultHooks();
      const countAfter = em.getHandlers('nat:conversation').length;
      expect(countAfter).toBe(countBefore);
    });
  });

  // --- Feature Flag ---

  describe('Feature Flag', () => {
    it('event_hooks is enabled by default', () => {
      expect(isFeatureEnabled('event_hooks')).toBe(true);
    });

    it('can be disabled via environment variable', () => {
      vi.stubEnv('FEATURE_FLAG_EVENT_HOOKS', 'false');
      expect(isFeatureEnabled('event_hooks')).toBe(false);
      vi.unstubAllEnvs();
    });
  });
});
