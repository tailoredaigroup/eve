import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runBootChecklist, stepHandlers } from '@/lib/boot/runner';
import { DEFAULT_BOOT_CHECKLIST } from '@/lib/boot/default-checklist';
import { isFeatureEnabled } from '@/lib/feature-flags';
import type { BootChecklist } from '@/lib/boot/types';

// Mock Supabase
const mockFrom = vi.fn();

vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: mockFrom,
  }),
}));

vi.mock('@/lib/hooks', () => ({
  getEmitter: () => ({
    emit: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('@/lib/memory/budget', () => ({
  getCurrentUsage: vi.fn().mockResolvedValue({
    agentChars: 500,
    orgChars: 300,
    totalChars: 800,
    percentUsed: 0.18,
  }),
  needsConsolidation: vi.fn().mockReturnValue(false),
  consolidateMemory: vi.fn().mockResolvedValue({ beforeChars: 0, afterChars: 0, entriesConsolidated: 0 }),
}));

describe('Boot Automation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();

    // Default mock: successful DB queries
    mockFrom.mockImplementation((table: string) => {
      if (table === 'agents') {
        return {
          select: () => ({
            limit: () => Promise.resolve({ data: [{ id: 'agent-1' }], error: null }),
          }),
        };
      }
      if (table === 'alert_events') {
        return {
          select: () => ({
            eq: () => ({
              gte: () => ({
                order: () => ({
                  limit: () => Promise.resolve({ data: [], count: 0 }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'contact_intelligence') {
        return {
          select: () => ({
            eq: () => Promise.resolve({ data: [] }),
          }),
        };
      }
      if (table === 'org_boot_config') {
        return {
          update: () => ({
            eq: () => Promise.resolve({ error: null }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => Promise.resolve({ data: [], error: null }),
        }),
      };
    });
  });

  // --- Default Checklist ---

  describe('DEFAULT_BOOT_CHECKLIST', () => {
    it('has 4 steps', () => {
      expect(DEFAULT_BOOT_CHECKLIST.steps).toHaveLength(4);
    });

    it('has health_check as first and required step', () => {
      expect(DEFAULT_BOOT_CHECKLIST.steps[0].name).toBe('health_check');
      expect(DEFAULT_BOOT_CHECKLIST.steps[0].required).toBe(true);
    });

    it('has overnight_alerts as non-required', () => {
      const step = DEFAULT_BOOT_CHECKLIST.steps.find((s) => s.name === 'overnight_alerts');
      expect(step).toBeDefined();
      expect(step!.required).toBe(false);
    });

    it('has briefing_generation step', () => {
      const step = DEFAULT_BOOT_CHECKLIST.steps.find((s) => s.name === 'briefing_generation');
      expect(step).toBeDefined();
    });

    it('has memory_status step', () => {
      const step = DEFAULT_BOOT_CHECKLIST.steps.find((s) => s.name === 'memory_status');
      expect(step).toBeDefined();
    });
  });

  // --- runBootChecklist ---

  describe('runBootChecklist', () => {
    it('runs all steps and returns result', async () => {
      vi.stubEnv('OPENROUTER_API_KEY', 'test-key');

      const checklist: BootChecklist = {
        steps: [
          { name: 'health_check', timeoutMs: 10000, required: true },
          { name: 'overnight_alerts', timeoutMs: 15000, required: false },
        ],
      };

      const result = await runBootChecklist('agent-1', checklist);

      expect(result.agentId).toBe('agent-1');
      expect(result.steps).toHaveLength(2);
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
      expect(result.completedAt).toBeDefined();
    });

    it('marks overall pass when all required steps pass', async () => {
      vi.stubEnv('OPENROUTER_API_KEY', 'test-key');

      const checklist: BootChecklist = {
        steps: [
          { name: 'health_check', timeoutMs: 10000, required: true },
        ],
      };

      const result = await runBootChecklist('agent-1', checklist);
      expect(result.overallPass).toBe(true);
    });

    it('marks overall pass when only non-required steps fail', async () => {
      const checklist: BootChecklist = {
        steps: [
          { name: 'health_check', timeoutMs: 10000, required: true },
          { name: 'unknown_step', timeoutMs: 5000, required: false },
        ],
      };

      vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
      const result = await runBootChecklist('agent-1', checklist);

      expect(result.overallPass).toBe(true);
      expect(result.steps[1].success).toBe(false);
    });

    it('marks overall fail when required step fails', async () => {
      // Make health_check fail by breaking the DB mock
      mockFrom.mockImplementation((table: string) => {
        if (table === 'agents') {
          return {
            select: () => ({
              limit: () => Promise.resolve({ data: null, error: { message: 'connection refused' } }),
            }),
          };
        }
        if (table === 'org_boot_config') {
          return {
            update: () => ({
              eq: () => Promise.resolve({ error: null }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => Promise.resolve({ data: [], error: null }),
          }),
        };
      });

      const checklist: BootChecklist = {
        steps: [
          { name: 'health_check', timeoutMs: 10000, required: true },
        ],
      };

      const result = await runBootChecklist('agent-1', checklist);
      expect(result.overallPass).toBe(false);
      expect(result.steps[0].success).toBe(false);
      expect(result.steps[0].error).toContain('connection refused');
    });

    it('handles unknown step gracefully', async () => {
      const checklist: BootChecklist = {
        steps: [
          { name: 'nonexistent_step', timeoutMs: 5000, required: false },
        ],
      };

      const result = await runBootChecklist('agent-1', checklist);
      expect(result.steps[0].success).toBe(false);
      expect(result.steps[0].error).toContain('Unknown step');
    });

    it('isolates step timeouts', async () => {
      // Create a step that would timeout
      const originalHandler = stepHandlers.health_check;
      stepHandlers.health_check = async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        return { test: true };
      };

      const checklist: BootChecklist = {
        steps: [
          { name: 'health_check', timeoutMs: 50, required: true },
        ],
      };

      const result = await runBootChecklist('agent-1', checklist);
      expect(result.steps[0].success).toBe(false);
      expect(result.steps[0].error).toContain('timed out');

      // Restore
      stepHandlers.health_check = originalHandler;
    });

    it('records step durations', async () => {
      vi.stubEnv('OPENROUTER_API_KEY', 'test-key');

      const checklist: BootChecklist = {
        steps: [
          { name: 'health_check', timeoutMs: 10000, required: true },
        ],
      };

      const result = await runBootChecklist('agent-1', checklist);
      expect(result.steps[0].durationMs).toBeGreaterThanOrEqual(0);
      expect(typeof result.steps[0].durationMs).toBe('number');
    });

    it('saves boot result to org_boot_config', async () => {
      vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
      const mockUpdate = vi.fn().mockReturnValue({
        eq: () => Promise.resolve({ error: null }),
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'org_boot_config') {
          return { update: mockUpdate };
        }
        if (table === 'agents') {
          return {
            select: () => ({
              limit: () => Promise.resolve({ data: [{ id: 'agent-1' }], error: null }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => Promise.resolve({ data: [], error: null }),
          }),
        };
      });

      const checklist: BootChecklist = {
        steps: [{ name: 'health_check', timeoutMs: 10000, required: true }],
      };

      await runBootChecklist('agent-1', checklist);
      expect(mockUpdate).toHaveBeenCalled();
    });
  });

  // --- Step Handlers ---

  describe('Step Handlers', () => {
    it('health_check returns database and openRouter status', async () => {
      vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
      const result = await stepHandlers.health_check('agent-1');
      expect(result.database).toBe('connected');
      expect(result.openRouter).toBe('configured');
    });

    it('health_check reports missing openRouter key', async () => {
      delete process.env.OPENROUTER_API_KEY;
      const result = await stepHandlers.health_check('agent-1');
      expect(result.openRouter).toBe('missing');
    });

    it('overnight_alerts returns alert count', async () => {
      const result = await stepHandlers.overnight_alerts('agent-1');
      expect(result.alertCount).toBe(0);
      expect(result.recentAlerts).toEqual([]);
    });

    it('memory_status returns usage when budget enabled', async () => {
      const result = await stepHandlers.memory_status('agent-1');
      expect(result.totalChars).toBeDefined();
      expect(result.consolidated).toBe(false);
    });

    it('memory_status returns disabled when budget flag off', async () => {
      vi.stubEnv('FEATURE_FLAG_MEMORY_BUDGET', 'false');
      const result = await stepHandlers.memory_status('agent-1');
      expect(result.memoryBudget).toBe('disabled');
    });
  });

  // --- Feature Flag ---

  describe('Feature Flag', () => {
    it('boot_automation is enabled by default', () => {
      expect(isFeatureEnabled('boot_automation')).toBe(true);
    });

    it('can be disabled via environment variable', () => {
      vi.stubEnv('FEATURE_FLAG_BOOT_AUTOMATION', 'false');
      expect(isFeatureEnabled('boot_automation')).toBe(false);
    });
  });
});
