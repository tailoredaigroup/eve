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
const mockStalenessSelect = vi.fn();
const mockStalenessUpdate = vi.fn().mockResolvedValue({ error: null });
const mockUsageSelect = vi.fn();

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
      if (table === 'staleness_config') {
        return {
          select: () => ({
            order: () => Promise.resolve({ data: mockStalenessSelect(), error: null }),
          }),
          update: () => ({
            eq: () => Promise.resolve(mockStalenessUpdate()),
          }),
        };
      }
      if (table === 'ai_usage') {
        return {
          select: () => ({
            gte: () => Promise.resolve({ data: mockUsageSelect(), error: null }),
          }),
        };
      }
      return {
        select: () => ({ order: () => Promise.resolve({ data: [], error: null }) }),
      };
    },
  }),
}));

import { GET as GetStaleness, PUT as PutStaleness } from '@/app/api/staleness-config/route';
import { GET as GetAiUsage } from '@/app/api/ai/usage/route';

describe('Settings API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/staleness-config', () => {
    it('returns staleness configs for authenticated user', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockStalenessSelect.mockReturnValue([
        { id: '1', lead_temperature: 'hot', stale_days: 3, escalation_days: 1 },
        { id: '2', lead_temperature: 'warm', stale_days: 7, escalation_days: 2 },
      ]);

      const res = await GetStaleness(new NextRequest('http://localhost/api/staleness-config'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toHaveLength(2);
      expect(body[0].stale_days).toBe(3);
    });

    it('returns 401 when not authenticated', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });
      const res = await GetStaleness(new NextRequest('http://localhost/api/staleness-config'));
      expect(res.status).toBe(401);
    });
  });

  describe('PUT /api/staleness-config', () => {
    it('returns 403 for non-admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID, role: 'agent' } });

      const res = await PutStaleness(new NextRequest('http://localhost/api/staleness-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          configs: [{ id: '1', stale_days: 5, escalation_days: 2 }],
        }),
      }));
      expect(res.status).toBe(403);
    });

    it('updates config for admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID, role: 'admin' } });
      mockStalenessSelect.mockReturnValue([
        { id: '1', lead_temperature: 'hot', stale_days: 5, escalation_days: 2 },
      ]);

      const res = await PutStaleness(new NextRequest('http://localhost/api/staleness-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          configs: [{
            id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
            stale_days: 5,
            escalation_days: 2,
          }],
        }),
      }));
      expect(res.status).toBe(200);
    });

    it('validates stale_days range', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID, role: 'admin' } });

      const res = await PutStaleness(new NextRequest('http://localhost/api/staleness-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          configs: [{
            id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
            stale_days: 0, // Invalid: min is 1
            escalation_days: 2,
          }],
        }),
      }));
      expect(res.status).toBe(400);
    });
  });

  describe('GET /api/ai/usage', () => {
    it('returns 401 when not authenticated', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });
      const res = await GetAiUsage(new NextRequest('http://localhost/api/ai/usage'));
      expect(res.status).toBe(401);
    });

    it('returns 403 for non-admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID, role: 'agent' } });

      const res = await GetAiUsage(new NextRequest('http://localhost/api/ai/usage'));
      expect(res.status).toBe(403);
    });

    it('returns aggregated usage for admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID, role: 'admin' } });
      mockUsageSelect.mockReturnValue([
        { feature: 'ask_ncc', tokens_in: 1000, tokens_out: 500, estimated_cost: 0.01, success: true },
        { feature: 'ask_ncc', tokens_in: 800, tokens_out: 400, estimated_cost: 0.008, success: true },
        { feature: 'call_script', tokens_in: 1200, tokens_out: 600, estimated_cost: 0.013, success: false },
      ]);

      const res = await GetAiUsage(new NextRequest('http://localhost/api/ai/usage'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.total_calls).toBe(3);
      expect(body.features).toHaveLength(2);
      // ask_ncc should have 2 calls
      const askNcc = body.features.find((f: { feature: string }) => f.feature === 'ask_ncc');
      expect(askNcc.calls).toBe(2);
      // call_script should have 1 error
      const callScript = body.features.find((f: { feature: string }) => f.feature === 'call_script');
      expect(callScript.errors).toBe(1);
    });

    it('returns empty features when no usage', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID, role: 'admin' } });
      mockUsageSelect.mockReturnValue([]);

      const res = await GetAiUsage(new NextRequest('http://localhost/api/ai/usage'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.total_calls).toBe(0);
      expect(body.features).toHaveLength(0);
    });
  });
});
