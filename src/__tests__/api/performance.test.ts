import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const USER_ID = 'user-abc-123';
const AGENT_ID = 'agent-abc-123';

// Mock auth
const mockGetUser = vi.fn();
vi.mock('@/lib/db/supabase-server', () => ({
  createSupabaseServerClient: () => ({
    auth: { getUser: mockGetUser },
  }),
}));

// Mock service client
const mockAgentSelect = vi.fn();
vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      if (table === 'agents') {
        return {
          select: () => ({
            eq: () => ({
              single: mockAgentSelect,
            }),
          }),
        };
      }
      return {};
    },
  }),
}));

// Mock performance service
const mockComputeAll = vi.fn();
const mockDrillDown = vi.fn();

vi.mock('@/lib/services', () => ({
  performanceService: {
    computeAllAgentMetrics: (...args: unknown[]) => mockComputeAll(...args),
    getAgentDrillDown: (...args: unknown[]) => mockDrillDown(...args),
  },
}));

import { GET } from '@/app/api/performance/route';
import { GET as DrillDown } from '@/app/api/performance/[agentId]/route';

describe('Performance API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/performance', () => {
    it('returns 401 when not authenticated', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });
      const res = await GET(new NextRequest('http://localhost/api/performance'));
      expect(res.status).toBe(401);
    });

    it('admin sees all agents', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID, role: 'admin' } });
      mockComputeAll.mockResolvedValue([
        { agent_id: 'a1', agent_name: 'Agent 1' },
        { agent_id: 'a2', agent_name: 'Agent 2' },
      ]);

      const res = await GET(new NextRequest('http://localhost/api/performance'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.role).toBe('admin');
      expect(body.agents).toHaveLength(2);
      // Admin: no filter passed
      expect(mockComputeAll).toHaveBeenCalledWith();
    });

    it('agent sees only own metrics', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID, role: 'agent' } });
      mockComputeAll.mockResolvedValue([{ agent_id: AGENT_ID, agent_name: 'Me' }]);

      const res = await GET(new NextRequest('http://localhost/api/performance'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.role).toBe('agent');
      // Agent: filtered to own ID
      expect(mockComputeAll).toHaveBeenCalledWith(AGENT_ID);
    });
  });

  describe('GET /api/performance/[agentId]', () => {
    it('returns 403 for non-admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID, role: 'agent' } });

      const res = await DrillDown(
        new NextRequest(`http://localhost/api/performance/${AGENT_ID}`),
        { params: Promise.resolve({ agentId: AGENT_ID }) }
      );
      expect(res.status).toBe(403);
    });

    it('returns drill-down contacts for admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID, role: 'admin' } });
      mockDrillDown.mockResolvedValue([
        { id: 'c1', first_name: 'John', last_name: 'Smith', last_note: 'Good call' },
      ]);

      const res = await DrillDown(
        new NextRequest(`http://localhost/api/performance/${AGENT_ID}`),
        { params: Promise.resolve({ agentId: AGENT_ID }) }
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.contacts).toHaveLength(1);
      expect(body.contacts[0].last_note).toBe('Good call');
    });

    it('agent cannot access other agents drill-down', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID, role: 'agent' } });

      const otherAgentId = 'other-agent-id';
      const res = await DrillDown(
        new NextRequest(`http://localhost/api/performance/${otherAgentId}`),
        { params: Promise.resolve({ agentId: otherAgentId }) }
      );
      expect(res.status).toBe(403);
    });
  });
});
