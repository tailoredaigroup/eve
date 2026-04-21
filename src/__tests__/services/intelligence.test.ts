import { describe, it, expect } from 'vitest';
import { computeForContact } from '@/lib/services/intelligence';
import type { ContactEvent, StalenessConfig } from '@/types';

const CONTACT_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const NOW = new Date('2026-04-02T12:00:00Z');

// Helper to build staleness config map
function buildStalenessMap(overrides?: Partial<Record<string, number>>): Map<string, StalenessConfig> {
  const defaults: Array<{ temp: string; days: number; esc: number }> = [
    { temp: 'hot', days: 3, esc: 1 },
    { temp: 'warm', days: 7, esc: 2 },
    { temp: 'cool', days: 14, esc: 3 },
    { temp: 'cold', days: 30, esc: 7 },
    { temp: 'dead', days: 90, esc: 14 },
  ];
  const map = new Map<string, StalenessConfig>();
  for (const d of defaults) {
    map.set(d.temp, {
      id: `config-${d.temp}`,
      lead_temperature: d.temp,
      stale_days: overrides?.[d.temp] ?? d.days,
      escalation_days: d.esc,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
  }
  return map;
}

// Helper to build a contact event
function makeEvent(overrides: Partial<ContactEvent> & { created_at: string }): ContactEvent {
  return {
    id: `evt-${Math.random().toString(36).slice(2, 8)}`,
    contact_id: CONTACT_ID,
    event_type: 'field_change',
    field_name: null,
    old_value: null,
    new_value: null,
    metadata: {},
    actor_type: 'system',
    actor_id: null,
    ...overrides,
  };
}

function daysAgo(days: number): string {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

const stalenessMap = buildStalenessMap();

describe('computeForContact', () => {
  const baseContact = {
    id: CONTACT_ID,
    ncc_composite_score: 50,
    lead_temperature: 'warm' as const,
    assigned_agent_id: 'agent-1',
  };

  // =====================================================
  // Score Trajectory
  // =====================================================

  describe('score trajectory', () => {
    it('returns "rising" when score increased by more than 5', () => {
      const events = [
        makeEvent({
          event_type: 'score_change',
          field_name: 'ncc_composite_score',
          old_value: '"40"',
          new_value: '"44"',
          created_at: daysAgo(35),
        }),
      ];
      const contact = { ...baseContact, ncc_composite_score: 50 };
      const result = computeForContact(contact, events, stalenessMap, NOW);
      // oldScore from event at 35 days ago = 44, current = 50, delta = 6 > 5
      expect(result.score_trajectory).toBe('rising');
      expect(result.score_30d_delta).toBe(6);
    });

    it('returns "falling" when score decreased by more than 5', () => {
      const events = [
        makeEvent({
          event_type: 'score_change',
          field_name: 'ncc_composite_score',
          old_value: '"55"',
          new_value: '"60"',
          created_at: daysAgo(35),
        }),
      ];
      const contact = { ...baseContact, ncc_composite_score: 50 };
      const result = computeForContact(contact, events, stalenessMap, NOW);
      // oldScore = 60 (from 35 days ago event's new_value), current = 50, delta = -10
      expect(result.score_trajectory).toBe('falling');
      expect(result.score_30d_delta).toBe(-10);
    });

    it('returns "stable" when score change is within 5 points', () => {
      const events = [
        makeEvent({
          event_type: 'score_change',
          field_name: 'ncc_composite_score',
          old_value: '"48"',
          new_value: '"49"',
          created_at: daysAgo(35),
        }),
      ];
      const contact = { ...baseContact, ncc_composite_score: 50 };
      const result = computeForContact(contact, events, stalenessMap, NOW);
      expect(result.score_trajectory).toBe('stable');
    });

    it('returns "stable" with no score events', () => {
      const result = computeForContact(baseContact, [], stalenessMap, NOW);
      expect(result.score_trajectory).toBe('stable');
      expect(result.score_30d_delta).toBe(0);
    });
  });

  // =====================================================
  // Last Meaningful Contact
  // =====================================================

  describe('last meaningful contact', () => {
    it('identifies agent contact with note as meaningful', () => {
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          actor_id: 'agent-1',
          metadata: { note: 'Discussed renovation timeline' },
          created_at: daysAgo(2),
        }),
      ];
      const result = computeForContact(baseContact, events, stalenessMap, NOW);
      expect(result.last_meaningful_contact_at).toBeDefined();
      expect(result.last_contact_note).toBe('Discussed renovation timeline');
      expect(result.days_since_contact).toBe(2);
    });

    it('ignores timestamp-only contacts (no note)', () => {
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          actor_id: 'agent-1',
          metadata: {},
          created_at: daysAgo(1),
        }),
      ];
      const result = computeForContact(baseContact, events, stalenessMap, NOW);
      expect(result.last_meaningful_contact_at).toBeNull();
      expect(result.days_since_contact).toBeNull();
    });

    it('computes days_since_contact correctly', () => {
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Called back' },
          created_at: daysAgo(5),
        }),
      ];
      const result = computeForContact(baseContact, events, stalenessMap, NOW);
      expect(result.days_since_contact).toBe(5);
    });
  });

  // =====================================================
  // Staleness Detection
  // =====================================================

  describe('staleness detection', () => {
    it('hot lead is stale after 3 days', () => {
      const contact = { ...baseContact, lead_temperature: 'hot' as const };
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Initial call' },
          created_at: daysAgo(4),
        }),
      ];
      const result = computeForContact(contact, events, stalenessMap, NOW);
      expect(result.is_stale).toBe(true);
      expect(result.stale_reason).toContain('4 days');
      expect(result.stale_reason).toContain('threshold: 3');
    });

    it('warm lead is stale after 7 days', () => {
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Follow up' },
          created_at: daysAgo(8),
        }),
      ];
      const result = computeForContact(baseContact, events, stalenessMap, NOW);
      expect(result.is_stale).toBe(true);
      expect(result.stale_reason).toContain('threshold: 7');
    });

    it('cold lead is stale after 30 days', () => {
      const contact = { ...baseContact, lead_temperature: 'cold' as const };
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Checked in' },
          created_at: daysAgo(31),
        }),
      ];
      const result = computeForContact(contact, events, stalenessMap, NOW);
      expect(result.is_stale).toBe(true);
      expect(result.stale_reason).toContain('threshold: 30');
    });

    it('contact with recent agent note is NOT stale', () => {
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Just talked' },
          created_at: daysAgo(2),
        }),
      ];
      const result = computeForContact(baseContact, events, stalenessMap, NOW);
      expect(result.is_stale).toBe(false);
      expect(result.stale_reason).toBeNull();
    });

    it('contact with no meaningful contact is stale', () => {
      const result = computeForContact(baseContact, [], stalenessMap, NOW);
      expect(result.is_stale).toBe(true);
      expect(result.stale_reason).toContain('No meaningful agent contact');
    });

    it('uses config from staleness_config, not hardcoded', () => {
      // Override warm to 100 days
      const customMap = buildStalenessMap({ warm: 100 });
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Called' },
          created_at: daysAgo(50),
        }),
      ];
      const result = computeForContact(baseContact, events, customMap, NOW);
      // 50 days < 100 day threshold, should NOT be stale
      expect(result.is_stale).toBe(false);
    });
  });

  // =====================================================
  // Relationship Health
  // =====================================================

  describe('relationship health', () => {
    it('strong when contact within half of stale threshold', () => {
      // warm = 7 days, half = 3.5 days
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Good call' },
          created_at: daysAgo(3),
        }),
      ];
      const result = computeForContact(baseContact, events, stalenessMap, NOW);
      expect(result.relationship_health).toBe('strong');
    });

    it('cooling when contact within stale threshold', () => {
      // warm = 7 days, between 3.5 and 7
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Needs follow up' },
          created_at: daysAgo(5),
        }),
      ];
      const result = computeForContact(baseContact, events, stalenessMap, NOW);
      expect(result.relationship_health).toBe('cooling');
    });

    it('cold when contact within 2x stale threshold', () => {
      // warm = 7, between 7 and 14
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Left voicemail' },
          created_at: daysAgo(10),
        }),
      ];
      const result = computeForContact(baseContact, events, stalenessMap, NOW);
      expect(result.relationship_health).toBe('cold');
    });

    it('lost when contact beyond 2x stale threshold', () => {
      // warm = 7, beyond 14
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Long ago' },
          created_at: daysAgo(20),
        }),
      ];
      const result = computeForContact(baseContact, events, stalenessMap, NOW);
      expect(result.relationship_health).toBe('lost');
    });

    it('null when no meaningful contact exists', () => {
      const result = computeForContact(baseContact, [], stalenessMap, NOW);
      expect(result.relationship_health).toBeNull();
    });
  });

  // =====================================================
  // Key Events
  // =====================================================

  describe('key events', () => {
    it('returns last 5 events since last meaningful contact', () => {
      const meaningfulContact = makeEvent({
        event_type: 'agent_contact',
        field_name: 'last_agent_contact',
        actor_type: 'agent',
        metadata: { note: 'Spoke' },
        created_at: daysAgo(10),
      });
      const recentEvents = Array.from({ length: 8 }, (_, i) =>
        makeEvent({
          event_type: 'field_change',
          field_name: 'email',
          created_at: daysAgo(9 - i),
        })
      );
      const result = computeForContact(
        baseContact,
        [meaningfulContact, ...recentEvents],
        stalenessMap,
        NOW
      );
      expect(result.key_events_since_last_contact).toHaveLength(5);
    });

    it('returns empty when no events after last contact', () => {
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Recent' },
          created_at: daysAgo(1),
        }),
      ];
      const result = computeForContact(baseContact, events, stalenessMap, NOW);
      expect(result.key_events_since_last_contact).toHaveLength(0);
    });
  });

  // =====================================================
  // Needs Attention
  // =====================================================

  describe('needs_attention', () => {
    it('true when stale', () => {
      const result = computeForContact(baseContact, [], stalenessMap, NOW);
      expect(result.needs_attention).toBe(true);
      expect(result.attention_reason).toContain('stale');
    });

    it('true when score falling', () => {
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Recent' },
          created_at: daysAgo(1),
        }),
        makeEvent({
          event_type: 'score_change',
          field_name: 'ncc_composite_score',
          old_value: '"55"',
          new_value: '"60"',
          created_at: daysAgo(35),
        }),
      ];
      const contact = { ...baseContact, ncc_composite_score: 50 };
      const result = computeForContact(contact, events, stalenessMap, NOW);
      expect(result.needs_attention).toBe(true);
      expect(result.attention_reason).toContain('score declining');
    });

    it('true when unassigned', () => {
      const contact = { ...baseContact, assigned_agent_id: null };
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Recent' },
          created_at: daysAgo(1),
        }),
      ];
      const result = computeForContact(contact, events, stalenessMap, NOW);
      expect(result.needs_attention).toBe(true);
      expect(result.attention_reason).toContain('unassigned');
    });

    it('false when contact is healthy and assigned', () => {
      const events = [
        makeEvent({
          event_type: 'agent_contact',
          field_name: 'last_agent_contact',
          actor_type: 'agent',
          metadata: { note: 'Great call' },
          created_at: daysAgo(2),
        }),
      ];
      const result = computeForContact(baseContact, events, stalenessMap, NOW);
      expect(result.needs_attention).toBe(false);
      expect(result.attention_reason).toBeNull();
    });
  });

  // =====================================================
  // Edge Cases
  // =====================================================

  describe('edge cases', () => {
    it('handles empty event history with sensible defaults', () => {
      const result = computeForContact(baseContact, [], stalenessMap, NOW);
      expect(result.score_trajectory).toBe('stable');
      expect(result.score_30d_delta).toBe(0);
      expect(result.last_meaningful_contact_at).toBeNull();
      expect(result.days_since_contact).toBeNull();
      expect(result.relationship_health).toBeNull();
      expect(result.key_events_since_last_contact).toHaveLength(0);
      expect(result.needs_attention).toBe(true);
      expect(result.is_stale).toBe(true);
    });

    it('computed_at is set to now', () => {
      const result = computeForContact(baseContact, [], stalenessMap, NOW);
      expect(result.computed_at).toBe(NOW.toISOString());
    });
  });
});
