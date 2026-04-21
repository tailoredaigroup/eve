import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const USER_ID = 'user-abc-123';
const AGENT_ID = 'agent-abc-123';
const ALERT_ID = 'alert-abc-123';

// Mock auth
const mockGetUser = vi.fn();
vi.mock('@/lib/db/supabase-server', () => ({
  createSupabaseServerClient: () => ({
    auth: { getUser: mockGetUser },
  }),
}));

// Mock service client for agent lookup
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

// Mock alert service
const mockListAlerts = vi.fn().mockResolvedValue({ alerts: [], total: 0 });
const mockDismissAlert = vi.fn().mockResolvedValue({ id: ALERT_ID, status: 'dismissed' });
const mockRunJob = vi.fn().mockResolvedValue({ created: 5, delivered: 3, duplicates: 2, alreadyRan: false });
const mockGetPrefs = vi.fn().mockResolvedValue(null);
const mockUpsertPrefs = vi.fn().mockResolvedValue({ user_id: AGENT_ID, email_enabled: true });

vi.mock('@/lib/services', () => ({
  alertService: {
    listAlerts: (...args: unknown[]) => mockListAlerts(...args),
    dismissAlert: (...args: unknown[]) => mockDismissAlert(...args),
    runAlertCheckJob: (...args: unknown[]) => mockRunJob(...args),
    getAlertPreferences: (...args: unknown[]) => mockGetPrefs(...args),
    upsertAlertPreferences: (...args: unknown[]) => mockUpsertPrefs(...args),
  },
}));

import { GET } from '@/app/api/alerts/route';
import { PATCH } from '@/app/api/alerts/[id]/route';
import { POST as CheckAlerts } from '@/app/api/jobs/check-alerts/route';
import { GET as GetPrefs, PUT as PutPrefs } from '@/app/api/alert-preferences/route';

describe('Alert API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/alerts', () => {
    it('returns 401 when not authenticated', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });
      const res = await GET(new NextRequest('http://localhost/api/alerts'));
      expect(res.status).toBe(401);
    });

    it('returns alerts for authenticated user', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID } });
      mockListAlerts.mockResolvedValue({
        alerts: [{ id: 'a1', alert_type: 'hot_lead' }],
        total: 1,
      });

      const res = await GET(new NextRequest('http://localhost/api/alerts'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.alerts).toHaveLength(1);
      expect(body.total).toBe(1);
    });

    it('passes filters to service', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID } });

      await GET(new NextRequest('http://localhost/api/alerts?alert_type=hot_lead&status=pending'));
      expect(mockListAlerts).toHaveBeenCalledWith(
        AGENT_ID,
        expect.objectContaining({ alert_type: 'hot_lead', status: 'pending' })
      );
    });
  });

  describe('PATCH /api/alerts/[id]', () => {
    it('dismisses an alert', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

      const res = await PATCH(
        new NextRequest(`http://localhost/api/alerts/${ALERT_ID}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'dismissed' }),
        }),
        { params: Promise.resolve({ id: ALERT_ID }) }
      );
      expect(res.status).toBe(200);
      expect(mockDismissAlert).toHaveBeenCalledWith(ALERT_ID);
    });

    it('rejects invalid status', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

      const res = await PATCH(
        new NextRequest(`http://localhost/api/alerts/${ALERT_ID}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'sent' }),
        }),
        { params: Promise.resolve({ id: ALERT_ID }) }
      );
      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/jobs/check-alerts', () => {
    it('runs alert check and returns results', async () => {
      const res = await CheckAlerts(
        new NextRequest('http://localhost/api/jobs/check-alerts', { method: 'POST' })
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.status).toBe('completed');
      expect(body.created).toBe(5);
      expect(body.delivered).toBe(3);
    });

    it('returns already_ran when idempotent', async () => {
      mockRunJob.mockResolvedValue({ created: 0, delivered: 0, duplicates: 0, alreadyRan: true });

      const res = await CheckAlerts(
        new NextRequest('http://localhost/api/jobs/check-alerts', { method: 'POST' })
      );
      const body = await res.json();
      expect(body.status).toBe('already_ran');
    });

    it('returns 500 on failure', async () => {
      mockRunJob.mockRejectedValue(new Error('Job failed'));

      const res = await CheckAlerts(
        new NextRequest('http://localhost/api/jobs/check-alerts', { method: 'POST' })
      );
      expect(res.status).toBe(500);
    });
  });

  describe('Alert Preferences API', () => {
    it('GET returns defaults when no preferences set', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID } });
      mockGetPrefs.mockResolvedValue(null);

      const res = await GetPrefs(new NextRequest('http://localhost/api/alert-preferences'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.email_enabled).toBe(true);
      expect(body.slack_enabled).toBe(false);
    });

    it('PUT updates preferences with validation', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelect.mockResolvedValue({ data: { id: AGENT_ID } });

      const res = await PutPrefs(new NextRequest('http://localhost/api/alert-preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email_enabled: false, slack_enabled: true }),
      }));
      expect(res.status).toBe(200);
      expect(mockUpsertPrefs).toHaveBeenCalledWith(
        AGENT_ID,
        expect.objectContaining({ email_enabled: false, slack_enabled: true })
      );
    });
  });
});
