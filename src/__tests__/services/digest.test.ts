import { describe, it, expect } from 'vitest';
import { buildDigestContent, getWeekStart, type DigestData } from '@/lib/services/digest';

function makeDigestData(overrides: Partial<DigestData> = {}): DigestData {
  return {
    weekStart: '2026-03-30',
    newHotLeads: [
      { first_name: 'John', last_name: 'Smith' },
      { first_name: 'Jane', last_name: 'Doe' },
    ],
    newContactsImported: 15,
    pipelineValue: 2500000,
    pipelineValueDelta: null,
    staleLeadCount: 8,
    staleByAgent: [
      { agent_name: 'Agent A', count: 5 },
      { agent_name: 'Agent B', count: 3 },
    ],
    unactedAlertCount: 4,
    contextNotes: [
      { note: 'Agent C is on leave until April 15', entity_type: 'agent' },
    ],
    topPerformer: { name: 'Agent A', metric: '8 meaningful contacts/week' },
    needsCoaching: { name: 'Agent B', metric: 'no meaningful contacts this month' },
    agentsWithUncontacted: [
      { name: 'Agent B', count: 7 },
    ],
    topSource: { name: 'fello', count: 120, percentage: 45 },
    dataAgeDays: 45,
    ...overrides,
  };
}

describe('Digest Service', () => {
  describe('getWeekStart', () => {
    it('returns Monday of the current week', () => {
      // 2026-04-02 is a Thursday
      expect(getWeekStart(new Date('2026-04-02T12:00:00Z'))).toBe('2026-03-30');
    });

    it('handles Sunday correctly', () => {
      // 2026-04-05 is a Sunday — should return Monday 2026-03-30
      expect(getWeekStart(new Date('2026-04-05T12:00:00Z'))).toBe('2026-03-30');
    });

    it('handles Monday correctly', () => {
      expect(getWeekStart(new Date('2026-03-30T12:00:00Z'))).toBe('2026-03-30');
    });
  });

  describe('buildDigestContent', () => {
    it('includes correct week date', () => {
      const content = buildDigestContent(makeDigestData());
      expect(content).toContain('Week of 2026-03-30');
    });

    it('includes hot lead count and names', () => {
      const content = buildDigestContent(makeDigestData());
      expect(content).toContain('2 new hot leads');
      expect(content).toContain('John Smith');
      expect(content).toContain('Jane Doe');
    });

    it('includes stale lead count with agent breakdown', () => {
      const content = buildDigestContent(makeDigestData());
      expect(content).toContain('8 stale leads');
      expect(content).toContain('Agent A: 5');
      expect(content).toContain('Agent B: 3');
    });

    it('includes agent performance section', () => {
      const content = buildDigestContent(makeDigestData());
      expect(content).toContain('Top performer: Agent A');
      expect(content).toContain('8 meaningful contacts/week');
      expect(content).toContain('Needs coaching: Agent B');
    });

    it('includes context notes', () => {
      const content = buildDigestContent(makeDigestData());
      expect(content).toContain('Agent C is on leave until April 15');
    });

    it('includes confidence note when data age < 90 days', () => {
      const content = buildDigestContent(makeDigestData({ dataAgeDays: 45 }));
      expect(content).toContain('45 days of data');
      expect(content).toContain('early signals');
    });

    it('omits confidence note when data age >= 90 days', () => {
      const content = buildDigestContent(makeDigestData({ dataAgeDays: 120 }));
      expect(content).not.toContain('early signals');
    });

    it('includes top source', () => {
      const content = buildDigestContent(makeDigestData());
      expect(content).toContain('Top source: fello');
      expect(content).toContain('120 leads');
      expect(content).toContain('45%');
    });

    it('handles empty week gracefully', () => {
      const content = buildDigestContent(makeDigestData({
        newHotLeads: [],
        newContactsImported: 0,
        staleLeadCount: 0,
        staleByAgent: [],
        unactedAlertCount: 0,
        contextNotes: [],
        topPerformer: null,
        needsCoaching: null,
        agentsWithUncontacted: [],
        topSource: null,
      }));

      expect(content).toContain('No new hot leads this week');
      expect(content).toContain('0 new contacts imported');
      expect(content).toContain('No stale leads');
      expect(content).toContain('Not enough data for performance analysis yet');
    });

    it('includes unacted alert count', () => {
      const content = buildDigestContent(makeDigestData());
      expect(content).toContain('4 unacted alerts');
    });

    it('includes agents with uncontacted leads', () => {
      const content = buildDigestContent(makeDigestData());
      expect(content).toContain('Agent B has 7 active contacts');
    });

    it('includes pipeline value', () => {
      const content = buildDigestContent(makeDigestData());
      expect(content).toContain('$2,500,000');
    });

    it('includes new contacts imported count', () => {
      const content = buildDigestContent(makeDigestData());
      expect(content).toContain('15 new contacts imported');
    });
  });
});
