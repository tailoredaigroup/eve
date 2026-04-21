import { describe, it, expect, vi, beforeEach } from 'vitest';
import { checkSuppression } from '@/lib/services/suppression';
import { isFeatureEnabled } from '@/lib/feature-flags';
import type { DigestData } from '@/lib/services/digest';

function makeDigestData(overrides: Partial<DigestData> = {}): DigestData {
  return {
    weekStart: '2026-04-07',
    newHotLeads: [],
    newContactsImported: 2,
    pipelineValue: 1000000,
    pipelineValueDelta: null,
    staleLeadCount: 2,
    staleByAgent: [],
    unactedAlertCount: 1,
    contextNotes: [],
    topPerformer: null,
    needsCoaching: null,
    agentsWithUncontacted: [],
    topSource: null,
    dataAgeDays: 30,
    ...overrides,
  };
}

describe('Silent Suppression', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  describe('checkSuppression', () => {
    it('suppresses when all items are routine', () => {
      const data = makeDigestData();
      const result = checkSuppression(data);
      expect(result.suppress).toBe(true);
      expect(result.reason).toContain('All items routine');
    });

    it('does not suppress when hot leads exist', () => {
      const data = makeDigestData({
        newHotLeads: [{ first_name: 'John', last_name: 'Smith' }],
      });
      const result = checkSuppression(data);
      expect(result.suppress).toBe(false);
      expect(result.reason).toBeNull();
    });

    it('does not suppress when stale lead count >= 5', () => {
      const data = makeDigestData({ staleLeadCount: 5 });
      const result = checkSuppression(data);
      expect(result.suppress).toBe(false);
    });

    it('suppresses when stale lead count < 5', () => {
      const data = makeDigestData({ staleLeadCount: 4 });
      const result = checkSuppression(data);
      expect(result.suppress).toBe(true);
    });

    it('does not suppress when unacted alerts >= 3', () => {
      const data = makeDigestData({ unactedAlertCount: 3 });
      const result = checkSuppression(data);
      expect(result.suppress).toBe(false);
    });

    it('does not suppress when coaching needed', () => {
      const data = makeDigestData({
        needsCoaching: { name: 'Agent B', metric: 'no meaningful contacts' },
      });
      const result = checkSuppression(data);
      expect(result.suppress).toBe(false);
    });

    it('does not suppress when agents have uncontacted leads', () => {
      const data = makeDigestData({
        agentsWithUncontacted: [{ name: 'Agent A', count: 7 }],
      });
      const result = checkSuppression(data);
      expect(result.suppress).toBe(false);
    });

    it('does not suppress when active context notes exist', () => {
      const data = makeDigestData({
        contextNotes: [{ note: 'Agent on leave', entity_type: 'agent' }],
      });
      const result = checkSuppression(data);
      expect(result.suppress).toBe(false);
    });

    it('does not suppress when multiple actionable signals present', () => {
      const data = makeDigestData({
        newHotLeads: [{ first_name: 'Jane', last_name: 'Doe' }],
        staleLeadCount: 10,
        unactedAlertCount: 5,
      });
      const result = checkSuppression(data);
      expect(result.suppress).toBe(false);
    });
  });

  describe('Feature Flag', () => {
    it('silent_suppression is enabled by default', () => {
      expect(isFeatureEnabled('silent_suppression')).toBe(true);
    });

    it('can be disabled via environment variable', () => {
      vi.stubEnv('FEATURE_FLAG_SILENT_SUPPRESSION', 'false');
      expect(isFeatureEnabled('silent_suppression')).toBe(false);
    });
  });
});
