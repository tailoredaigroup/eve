import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  MAX_AGENT_MEMORY,
  MAX_ORG_MEMORY,
  TOTAL_BUDGET,
  CONSOLIDATION_THRESHOLD,
  needsConsolidation,
  getCapacityHeader,
  getCurrentUsage,
  checkBudgetBeforeSave,
  type MemoryUsage,
} from '@/lib/memory/budget';
import { isFeatureEnabled } from '@/lib/feature-flags';

// Mock Supabase
const mockSelect = vi.fn();
const mockUpdate = vi.fn();

vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: () => ({
      select: mockSelect,
      update: mockUpdate,
    }),
  }),
}));

vi.mock('@/lib/ai/openrouter-client', () => ({
  callAi: vi.fn().mockResolvedValue({
    content: 'Consolidated note text',
    tokensIn: 100,
    tokensOut: 50,
    cost: 0.001,
    model: 'test',
  }),
  isAiError: vi.fn().mockReturnValue(false),
}));

describe('Bounded Memory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  // --- Constants ---

  describe('Constants', () => {
    it('has correct budget values', () => {
      expect(MAX_AGENT_MEMORY).toBe(2200);
      expect(MAX_ORG_MEMORY).toBe(2200);
      expect(TOTAL_BUDGET).toBe(4400);
      expect(CONSOLIDATION_THRESHOLD).toBe(0.8);
    });
  });

  // --- needsConsolidation ---

  describe('needsConsolidation', () => {
    it('returns true when over 80% capacity', () => {
      const usage: MemoryUsage = {
        agentChars: 2000,
        orgChars: 1600,
        totalChars: 3600,
        percentUsed: 3600 / TOTAL_BUDGET,
      };
      expect(needsConsolidation(usage)).toBe(true);
    });

    it('returns false when under 80% capacity', () => {
      const usage: MemoryUsage = {
        agentChars: 1000,
        orgChars: 1000,
        totalChars: 2000,
        percentUsed: 2000 / TOTAL_BUDGET,
      };
      expect(needsConsolidation(usage)).toBe(false);
    });

    it('returns false at exactly 80% capacity', () => {
      const at80 = TOTAL_BUDGET * 0.8;
      const usage: MemoryUsage = {
        agentChars: at80 / 2,
        orgChars: at80 / 2,
        totalChars: at80,
        percentUsed: 0.8,
      };
      expect(needsConsolidation(usage)).toBe(false);
    });

    it('returns true at 81% capacity', () => {
      const at81 = TOTAL_BUDGET * 0.81;
      const usage: MemoryUsage = {
        agentChars: at81 / 2,
        orgChars: at81 / 2,
        totalChars: at81,
        percentUsed: 0.81,
      };
      expect(needsConsolidation(usage)).toBe(true);
    });
  });

  // --- getCapacityHeader ---

  describe('getCapacityHeader', () => {
    it('formats capacity header correctly', () => {
      const usage: MemoryUsage = {
        agentChars: 1500,
        orgChars: 1448,
        totalChars: 2948,
        percentUsed: 2948 / TOTAL_BUDGET,
      };
      const header = getCapacityHeader(usage);
      expect(header).toBe('MEMORY [67% — 2,948/4,400 chars]');
    });

    it('shows 0% for empty memory', () => {
      const usage: MemoryUsage = {
        agentChars: 0,
        orgChars: 0,
        totalChars: 0,
        percentUsed: 0,
      };
      const header = getCapacityHeader(usage);
      expect(header).toBe('MEMORY [0% — 0/4,400 chars]');
    });

    it('shows 100% for full memory', () => {
      const usage: MemoryUsage = {
        agentChars: MAX_AGENT_MEMORY,
        orgChars: MAX_ORG_MEMORY,
        totalChars: TOTAL_BUDGET,
        percentUsed: 1.0,
      };
      const header = getCapacityHeader(usage);
      expect(header).toBe('MEMORY [100% — 4,400/4,400 chars]');
    });
  });

  // --- getCurrentUsage ---

  describe('getCurrentUsage', () => {
    it('calculates usage from context notes', async () => {
      // First call: agent notes
      mockSelect
        .mockReturnValueOnce({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [{ note: 'Agent note 1' }, { note: 'Agent note 22' }],
              }),
            }),
          }),
        });
      // Second call: org notes
      mockSelect
        .mockReturnValueOnce({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue({
                data: [{ note: 'Org note A' }, { note: 'Org note BB' }],
              }),
            }),
          }),
        });

      const usage = await getCurrentUsage('agent-1');

      expect(usage.agentChars).toBe('Agent note 1'.length + 'Agent note 22'.length);
      expect(usage.orgChars).toBe('Org note A'.length + 'Org note BB'.length);
      expect(usage.totalChars).toBe(usage.agentChars + usage.orgChars);
      expect(usage.percentUsed).toBeCloseTo(usage.totalChars / TOTAL_BUDGET);
    });
  });

  // --- Feature Flag ---

  describe('Feature Flag', () => {
    it('memory_budget is enabled by default', () => {
      expect(isFeatureEnabled('memory_budget')).toBe(true);
    });

    it('can be disabled via environment variable', () => {
      vi.stubEnv('FEATURE_FLAG_MEMORY_BUDGET', 'false');
      expect(isFeatureEnabled('memory_budget')).toBe(false);
    });
  });
});
