import { describe, it, expect } from 'vitest';
import {
  computeResponseTime,
  computeConversionRate,
  computeActivityCadence,
  computePipelineValue,
  applyColorCoding,
  type AgentMetrics,
  type MetricColors,
} from '@/lib/services/performance';
import type { ContactEvent, Contact } from '@/types';

const NOW = new Date('2026-04-02T12:00:00Z');
const CONTACT_ID = 'contact-1';
const CONTACT_ID_2 = 'contact-2';

function makeEvent(overrides: Partial<ContactEvent> & { created_at: string; contact_id: string }): ContactEvent {
  return {
    id: `evt-${Math.random().toString(36).slice(2, 8)}`,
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

const neutralColor: MetricColors = {
  response_time: 'neutral',
  conversion_rate: 'neutral',
  activity_cadence: 'neutral',
  pipeline_value: 'neutral',
};

describe('Performance Computation', () => {
  // =====================================================
  // Response Time
  // =====================================================

  describe('computeResponseTime', () => {
    it('computes average days from assignment to first noted contact', () => {
      const contacts = [{ id: CONTACT_ID }];
      const events = [
        makeEvent({
          contact_id: CONTACT_ID,
          event_type: 'assignment_change',
          created_at: daysAgo(10),
        }),
        makeEvent({
          contact_id: CONTACT_ID,
          event_type: 'agent_contact',
          metadata: { note: 'Called and discussed' },
          created_at: daysAgo(8),
        }),
      ];

      const { responseTimeDays } = computeResponseTime(contacts, events, NOW);
      expect(responseTimeDays).toBe(2);
    });

    it('excludes timestamp-only contacts from response time', () => {
      const contacts = [{ id: CONTACT_ID }];
      const events = [
        makeEvent({
          contact_id: CONTACT_ID,
          event_type: 'assignment_change',
          created_at: daysAgo(10),
        }),
        // Timestamp-only (no note) — should NOT count
        makeEvent({
          contact_id: CONTACT_ID,
          event_type: 'agent_contact',
          metadata: {},
          created_at: daysAgo(9),
        }),
        // With note — this is the first meaningful contact
        makeEvent({
          contact_id: CONTACT_ID,
          event_type: 'agent_contact',
          metadata: { note: 'Discussed options' },
          created_at: daysAgo(7),
        }),
      ];

      const { responseTimeDays, checkInCount } = computeResponseTime(contacts, events, NOW);
      expect(responseTimeDays).toBe(3); // 10 - 7 = 3 days
      expect(checkInCount).toBe(1); // The timestamp-only contact
    });

    it('returns null when no noted contacts exist', () => {
      const contacts = [{ id: CONTACT_ID }];
      const events = [
        makeEvent({
          contact_id: CONTACT_ID,
          event_type: 'assignment_change',
          created_at: daysAgo(10),
        }),
      ];

      const { responseTimeDays } = computeResponseTime(contacts, events, NOW);
      expect(responseTimeDays).toBeNull();
    });

    it('returns null for agent with no contacts', () => {
      const { responseTimeDays } = computeResponseTime([], [], NOW);
      expect(responseTimeDays).toBeNull();
    });

    it('averages across multiple contacts', () => {
      const contacts = [{ id: CONTACT_ID }, { id: CONTACT_ID_2 }];
      const events = [
        // Contact 1: 2 day response
        makeEvent({ contact_id: CONTACT_ID, event_type: 'assignment_change', created_at: daysAgo(10) }),
        makeEvent({ contact_id: CONTACT_ID, event_type: 'agent_contact', metadata: { note: 'Called' }, created_at: daysAgo(8) }),
        // Contact 2: 4 day response
        makeEvent({ contact_id: CONTACT_ID_2, event_type: 'assignment_change', created_at: daysAgo(10) }),
        makeEvent({ contact_id: CONTACT_ID_2, event_type: 'agent_contact', metadata: { note: 'Called' }, created_at: daysAgo(6) }),
      ];

      const { responseTimeDays } = computeResponseTime(contacts, events, NOW);
      expect(responseTimeDays).toBe(3); // (2 + 4) / 2 = 3
    });
  });

  // =====================================================
  // Conversion Rate
  // =====================================================

  describe('computeConversionRate', () => {
    it('computes rate from stage changes', () => {
      const events = [
        makeEvent({ contact_id: CONTACT_ID, event_type: 'stage_change', new_value: '"qualified"', created_at: daysAgo(5) }),
        makeEvent({ contact_id: CONTACT_ID_2, event_type: 'stage_change', new_value: '"lost"', created_at: daysAgo(3) }),
      ];

      const { rate, positive, negative } = computeConversionRate(events);
      expect(positive).toBe(1);
      expect(negative).toBe(1);
      expect(rate).toBe(50);
    });

    it('returns null when no conversions exist', () => {
      const { rate } = computeConversionRate([]);
      expect(rate).toBeNull();
    });

    it('counts advanced stages (qualified, appointment_set, etc.) as positive', () => {
      const events = [
        makeEvent({ contact_id: 'c1', event_type: 'stage_change', new_value: '"qualified"', created_at: daysAgo(5) }),
        makeEvent({ contact_id: 'c2', event_type: 'stage_change', new_value: '"appointment_set"', created_at: daysAgo(4) }),
        makeEvent({ contact_id: 'c3', event_type: 'stage_change', new_value: '"closed"', created_at: daysAgo(3) }),
      ];

      const { rate, positive } = computeConversionRate(events);
      expect(positive).toBe(3);
      expect(rate).toBe(100);
    });
  });

  // =====================================================
  // Activity Cadence
  // =====================================================

  describe('computeActivityCadence', () => {
    it('averages noted contacts per week over 4 weeks', () => {
      // 8 noted contacts in 4 weeks = 2/week
      const events = Array.from({ length: 8 }, (_, i) =>
        makeEvent({
          contact_id: CONTACT_ID,
          event_type: 'agent_contact',
          metadata: { note: `Note ${i}` },
          created_at: daysAgo(i * 3 + 1),
        })
      );

      const cadence = computeActivityCadence(events, NOW);
      expect(cadence).toBe(2);
    });

    it('excludes contacts older than 4 weeks', () => {
      const events = [
        makeEvent({ contact_id: CONTACT_ID, event_type: 'agent_contact', metadata: { note: 'Recent' }, created_at: daysAgo(1) }),
        makeEvent({ contact_id: CONTACT_ID, event_type: 'agent_contact', metadata: { note: 'Old' }, created_at: daysAgo(30) }),
      ];

      const cadence = computeActivityCadence(events, NOW);
      expect(cadence).toBe(0.3); // 1 / 4 = 0.25 rounded to 0.3
    });

    it('returns 0 for no activity', () => {
      expect(computeActivityCadence([], NOW)).toBe(0);
    });
  });

  // =====================================================
  // Pipeline Value
  // =====================================================

  describe('computePipelineValue', () => {
    it('sums property_value for active contacts only', () => {
      const contacts: Pick<Contact, 'property_value' | 'lead_stage'>[] = [
        { property_value: 500000, lead_stage: 'engaged' },
        { property_value: 300000, lead_stage: 'qualified' },
        { property_value: 200000, lead_stage: 'lost' }, // excluded
        { property_value: 100000, lead_stage: 'closed' }, // excluded
      ];

      expect(computePipelineValue(contacts)).toBe(800000);
    });

    it('returns 0 when no active contacts', () => {
      expect(computePipelineValue([])).toBe(0);
    });

    it('handles null property_value', () => {
      const contacts: Pick<Contact, 'property_value' | 'lead_stage'>[] = [
        { property_value: null, lead_stage: 'new' },
        { property_value: 100000, lead_stage: 'engaged' },
      ];

      expect(computePipelineValue(contacts)).toBe(100000);
    });
  });

  // =====================================================
  // Color Coding
  // =====================================================

  describe('applyColorCoding', () => {
    it('assigns green/yellow/red based on relative position', () => {
      const metrics: AgentMetrics[] = [
        { agent_id: 'a1', agent_name: 'A', response_time_days: 1, check_in_count: 0, conversion_rate: 80, conversions_positive: 4, conversions_negative: 1, weekly_meaningful_contacts: 10, pipeline_value: 1000000, active_contacts: 10, color: neutralColor },
        { agent_id: 'a2', agent_name: 'B', response_time_days: 3, check_in_count: 0, conversion_rate: 50, conversions_positive: 2, conversions_negative: 2, weekly_meaningful_contacts: 5, pipeline_value: 500000, active_contacts: 5, color: neutralColor },
        { agent_id: 'a3', agent_name: 'C', response_time_days: 7, check_in_count: 0, conversion_rate: 20, conversions_positive: 1, conversions_negative: 4, weekly_meaningful_contacts: 1, pipeline_value: 100000, active_contacts: 2, color: neutralColor },
      ];

      const result = applyColorCoding(metrics);

      // Response time: lower is better — agent A (1d) = green, C (7d) = red
      expect(result[0].color.response_time).toBe('green');
      expect(result[2].color.response_time).toBe('red');

      // Conversion rate: higher is better — agent A (80%) = green, C (20%) = red
      expect(result[0].color.conversion_rate).toBe('green');
      expect(result[2].color.conversion_rate).toBe('red');
    });

    it('returns empty array for empty input', () => {
      expect(applyColorCoding([])).toEqual([]);
    });

    it('handles all null values with neutral', () => {
      const metrics: AgentMetrics[] = [
        { agent_id: 'a1', agent_name: 'A', response_time_days: null, check_in_count: 0, conversion_rate: null, conversions_positive: 0, conversions_negative: 0, weekly_meaningful_contacts: 0, pipeline_value: 0, active_contacts: 0, color: neutralColor },
      ];

      const result = applyColorCoding(metrics);
      expect(result[0].color.response_time).toBe('neutral');
      expect(result[0].color.conversion_rate).toBe('neutral');
    });
  });

  // =====================================================
  // Edge Cases
  // =====================================================

  describe('edge cases', () => {
    it('new agent with no history returns sensible defaults', () => {
      const { responseTimeDays, checkInCount } = computeResponseTime([], [], NOW);
      expect(responseTimeDays).toBeNull();
      expect(checkInCount).toBe(0);

      const { rate } = computeConversionRate([]);
      expect(rate).toBeNull();

      expect(computeActivityCadence([], NOW)).toBe(0);
      expect(computePipelineValue([])).toBe(0);
    });
  });
});
