import { describe, it, expect, vi, beforeEach } from 'vitest';

const CONTACT_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

// Mock Supabase
const mockQueryResults = new Map<string, unknown>();

function buildChain() {
  return {
    eq: () => buildChain(),
    in: () => buildChain(),
    gte: () => buildChain(),
    or: () => buildChain(),
    order: () => buildChain(),
    limit: () => Promise.resolve({ data: mockQueryResults.get('default') ?? [], error: null }),
    single: () => Promise.resolve({
      data: mockQueryResults.get('single') ?? null,
      error: mockQueryResults.get('single') ? null : { code: 'PGRST116' },
    }),
  };
}

vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: () => ({
      select: () => buildChain(),
    }),
  }),
}));

// Mock performance service
vi.mock('@/lib/services/performance', () => ({
  computeAllAgentMetrics: vi.fn().mockResolvedValue([
    { agent_id: 'a1', agent_name: 'Test Agent', response_time_days: 2 },
  ]),
}));

import { dispatchTool } from '@/lib/ai/nat-tools';

describe('Nat Tools', () => {
  beforeEach(() => {
    mockQueryResults.clear();
  });

  describe('dispatchTool', () => {
    it('dispatches get_contact_intelligence', async () => {
      mockQueryResults.set('single', {
        contact_id: CONTACT_ID,
        score_trajectory: 'rising',
        is_stale: false,
      });

      const result = await dispatchTool('get_contact_intelligence', { contact_id: CONTACT_ID });
      expect(result.tool).toBe('get_contact_intelligence');
      expect(result.data).toBeDefined();
      expect(result.queriedAt).toBeDefined();
    });

    it('dispatches get_contact_events', async () => {
      mockQueryResults.set('default', [
        { id: 'evt-1', event_type: 'stage_change' },
      ]);

      const result = await dispatchTool('get_contact_events', { contact_id: CONTACT_ID, limit: 5 });
      expect(result.tool).toBe('get_contact_events');
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('dispatches get_stale_contacts', async () => {
      mockQueryResults.set('default', []);

      const result = await dispatchTool('get_stale_contacts', {});
      expect(result.tool).toBe('get_stale_contacts');
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('dispatches get_heating_contacts', async () => {
      mockQueryResults.set('default', []);

      const result = await dispatchTool('get_heating_contacts', {});
      expect(result.tool).toBe('get_heating_contacts');
    });

    it('dispatches get_agent_performance', async () => {
      const result = await dispatchTool('get_agent_performance', {});
      expect(result.tool).toBe('get_agent_performance');
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('dispatches get_context_notes', async () => {
      mockQueryResults.set('default', []);

      const result = await dispatchTool('get_context_notes', {
        entity_type: 'contact',
        entity_id: CONTACT_ID,
      });
      expect(result.tool).toBe('get_context_notes');
    });

    it('dispatches search_contacts', async () => {
      mockQueryResults.set('default', [
        { id: CONTACT_ID, first_name: 'John', last_name: 'Smith' },
      ]);

      const result = await dispatchTool('search_contacts', { query: 'John' });
      expect(result.tool).toBe('search_contacts');
    });

    it('returns null data for unknown tool', async () => {
      const result = await dispatchTool('unknown_tool', {});
      expect(result.tool).toBe('unknown_tool');
      expect(result.data).toBeNull();
    });
  });
});
