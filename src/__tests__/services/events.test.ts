import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock data
const CONTACT_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const USER_ID = 'user-abc-123';

const mockEvents = [
  {
    id: 'evt-1',
    contact_id: CONTACT_ID,
    event_type: 'stage_change',
    field_name: 'lead_stage',
    old_value: '"new"',
    new_value: '"engaged"',
    metadata: {},
    actor_type: 'agent',
    actor_id: USER_ID,
    created_at: '2026-04-01T12:00:00Z',
  },
  {
    id: 'evt-2',
    contact_id: CONTACT_ID,
    event_type: 'temperature_change',
    field_name: 'lead_temperature',
    old_value: '"cold"',
    new_value: '"warm"',
    metadata: {},
    actor_type: 'agent',
    actor_id: USER_ID,
    created_at: '2026-04-01T12:00:01Z',
  },
  {
    id: 'evt-3',
    contact_id: CONTACT_ID,
    event_type: 'field_change',
    field_name: 'email',
    old_value: '"old@test.com"',
    new_value: '"new@test.com"',
    metadata: {},
    actor_type: 'system',
    actor_id: 'system',
    created_at: '2026-04-01T11:00:00Z',
  },
];

// Mock Supabase
const mockRpc = vi.fn().mockResolvedValue({ error: null });

// Fluent query builder mock for getEventsForContact
let eventsQueryResult: { data: unknown; error: unknown; count: number | null };
const eventsEqCalls: Array<{ col: string; val: unknown }> = [];

function createEventsQueryBuilder() {
  return {
    eq: (col: string, val: unknown) => {
      eventsEqCalls.push({ col, val });
      return createEventsQueryBuilder();
    },
    order: (col: string, opts: unknown) => {
      return createEventsQueryBuilder();
    },
    range: (_from: number, _to: number) => {
      return Promise.resolve(eventsQueryResult);
    },
    limit: (n: number) => {
      return Promise.resolve(eventsQueryResult);
    },
  };
}

const mockSelect = vi.fn();

vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    rpc: mockRpc,
    from: (table: string) => {
      if (table === 'contact_events') {
        return {
          select: (...args: unknown[]) => {
            mockSelect(...args);
            return createEventsQueryBuilder();
          },
        };
      }
      return {};
    },
  }),
}));

import {
  setActorContext,
  getEventsForContact,
  getRecentEventsByType,
} from '@/lib/services/events';

describe('Event Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    eventsEqCalls.length = 0;
    eventsQueryResult = { data: mockEvents, error: null, count: mockEvents.length };
  });

  describe('setActorContext', () => {
    it('calls rpc set_config with the user ID', async () => {
      await setActorContext(USER_ID);
      expect(mockRpc).toHaveBeenCalledWith('set_config', {
        setting: 'app.current_user_id',
        value: USER_ID,
      });
    });

    it('passes the exact user ID string', async () => {
      const customId = 'custom-uuid-456';
      await setActorContext(customId);
      expect(mockRpc).toHaveBeenCalledWith('set_config', {
        setting: 'app.current_user_id',
        value: customId,
      });
    });
  });

  describe('getEventsForContact', () => {
    it('queries events for a specific contact', async () => {
      const result = await getEventsForContact({ contact_id: CONTACT_ID });
      expect(mockSelect).toHaveBeenCalledWith('*', { count: 'exact' });
      expect(eventsEqCalls[0]).toEqual({ col: 'contact_id', val: CONTACT_ID });
      expect(result.events).toHaveLength(3);
      expect(result.total).toBe(3);
    });

    it('returns correct event structure', async () => {
      const result = await getEventsForContact({ contact_id: CONTACT_ID });
      expect(result.events[0]).toHaveProperty('event_type', 'stage_change');
      expect(result.events[0]).toHaveProperty('actor_id', USER_ID);
    });

    it('filters by event_type when provided', async () => {
      eventsQueryResult = { data: [mockEvents[0]], error: null, count: 1 };

      const result = await getEventsForContact({
        contact_id: CONTACT_ID,
        event_type: 'stage_change',
      });
      // Should have two eq calls: contact_id and event_type
      expect(eventsEqCalls).toHaveLength(2);
      expect(eventsEqCalls[1]).toEqual({ col: 'event_type', val: 'stage_change' });
      expect(result.events).toHaveLength(1);
    });

    it('does not filter by event_type when not provided', async () => {
      await getEventsForContact({ contact_id: CONTACT_ID });
      // Should only have the contact_id eq call
      expect(eventsEqCalls).toHaveLength(1);
      expect(eventsEqCalls[0].col).toBe('contact_id');
    });

    it('returns empty array when no events exist', async () => {
      eventsQueryResult = { data: [], error: null, count: 0 };

      const result = await getEventsForContact({ contact_id: CONTACT_ID });
      expect(result.events).toHaveLength(0);
      expect(result.total).toBe(0);
    });

    it('throws on Supabase error', async () => {
      eventsQueryResult = { data: null, error: { message: 'DB error' }, count: null };

      await expect(
        getEventsForContact({ contact_id: CONTACT_ID })
      ).rejects.toThrow('Failed to list events: DB error');
    });
  });

  describe('getRecentEventsByType', () => {
    it('queries events filtered by type', async () => {
      const result = await getRecentEventsByType('stage_change');
      expect(eventsEqCalls.some(c => c.col === 'event_type' && c.val === 'stage_change')).toBe(true);
      expect(result).toHaveLength(3);
    });

    it('returns events for temperature_change type', async () => {
      eventsQueryResult = { data: [mockEvents[1]], error: null, count: 1 };
      const result = await getRecentEventsByType('temperature_change');
      expect(result).toHaveLength(1);
      expect(result[0].event_type).toBe('temperature_change');
    });

    it('returns empty array when no events of type exist', async () => {
      eventsQueryResult = { data: [], error: null, count: 0 };
      const result = await getRecentEventsByType('score_change');
      expect(result).toHaveLength(0);
    });

    it('throws on Supabase error', async () => {
      eventsQueryResult = { data: null, error: { message: 'Type query failed' }, count: null };

      await expect(
        getRecentEventsByType('stage_change')
      ).rejects.toThrow('Failed to list events by type: Type query failed');
    });
  });
});
