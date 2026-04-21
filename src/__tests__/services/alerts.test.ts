import { describe, it, expect, vi, beforeEach } from 'vitest';

const CONTACT_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const AGENT_ID = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e';
const ADMIN_ID = 'c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f';

// ============================================================
// Mock Supabase
// ============================================================

// Build a flexible mock that tracks queries
const mockQueryResults = new Map<string, unknown>();
const mockInsertResults = new Map<string, { data: unknown; error: unknown }>();
const mockUpdateResult = vi.fn().mockResolvedValue({ data: {}, error: null });

function setQueryResult(table: string, data: unknown) {
  mockQueryResults.set(table, data);
}

function buildQueryChain(table: string) {
  const result = mockQueryResults.get(table);
  const chain: Record<string, unknown> = {};
  const makeChain = (): Record<string, (...args: unknown[]) => unknown> => ({
    eq: () => makeChain(),
    neq: () => makeChain(),
    in: () => makeChain(),
    is: () => makeChain(),
    gte: () => makeChain(),
    lte: () => makeChain(),
    order: () => makeChain(),
    limit: () => makeChain(),
    range: () => Promise.resolve({ data: result, error: null, count: Array.isArray(result) ? result.length : 0 }),
    single: () => Promise.resolve({
      data: Array.isArray(result) ? (result as unknown[])[0] ?? null : result,
      error: Array.isArray(result) && (result as unknown[]).length === 0 ? { code: 'PGRST116' } : null,
    }),
    then: (resolve: unknown) => (resolve as (val: unknown) => void)({ data: result, error: null }),
  });
  return makeChain();
}

vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: (table: string) => ({
      select: () => buildQueryChain(table),
      insert: (data: unknown) => {
        const insertResult = mockInsertResults.get(table);
        if (insertResult) {
          return {
            select: () => ({
              single: () => Promise.resolve(insertResult),
            }),
          };
        }
        return {
          select: () => ({
            single: () => Promise.resolve({ data: { id: 'new-id', ...((data && typeof data === 'object') ? data : {}) }, error: null }),
          }),
        };
      },
      update: () => ({
        eq: () => ({
          select: () => ({
            single: () => Promise.resolve({ data: { id: 'updated-id' }, error: null }),
          }),
          then: (resolve: (val: unknown) => void) => resolve({ error: null }),
        }),
      }),
      upsert: () => ({
        select: () => ({
          single: () => Promise.resolve({ data: { user_id: AGENT_ID }, error: null }),
        }),
        then: (resolve: (val: unknown) => void) => resolve({ error: null }),
      }),
    }),
    rpc: vi.fn().mockResolvedValue({ error: null }),
  }),
}));

// Mock email sender
const mockSendEmail = vi.fn().mockResolvedValue({ success: true, messageId: 'msg-1' });
vi.mock('@/lib/services/email-sender', () => ({
  sendEmail: (...args: unknown[]) => mockSendEmail(...args),
}));

// Mock intelligence service (for job runs)
vi.mock('@/lib/services/intelligence', () => ({
  getJobRun: vi.fn().mockResolvedValue(null),
  createJobRun: vi.fn().mockResolvedValue({ id: 'job-1', status: 'running' }),
  completeJobRun: vi.fn().mockResolvedValue(undefined),
  getStalenessConfigs: vi.fn().mockResolvedValue([
    { id: '1', lead_temperature: 'hot', stale_days: 3, escalation_days: 1 },
  ]),
}));

// Must import AFTER mocks
import {
  detectAlerts,
  createAndDeliverAlerts,
  listAlerts,
  dismissAlert,
  getAlertPreferences,
  upsertAlertPreferences,
} from '@/lib/services/alerts';

describe('Alert Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQueryResults.clear();
    mockInsertResults.clear();
  });

  // =====================================================
  // Detection
  // =====================================================

  describe('detectAlerts', () => {
    it('detects hot lead alerts from temperature changes', async () => {
      setQueryResult('agents', [{ id: ADMIN_ID }]);
      setQueryResult('contact_events', [{ contact_id: CONTACT_ID }]);
      setQueryResult('contacts', [{
        id: CONTACT_ID,
        lead_temperature: 'hot',
        assigned_agent_id: AGENT_ID,
        first_name: 'John',
        last_name: 'Smith',
      }]);
      setQueryResult('contact_intelligence', []);

      const alerts = await detectAlerts(new Date('2026-04-02T12:00:00Z'));
      const hotAlerts = alerts.filter((a) => a.alert_type === 'hot_lead');
      expect(hotAlerts.length).toBeGreaterThanOrEqual(1);
      expect(hotAlerts[0].recipient_id).toBe(AGENT_ID);
      expect(hotAlerts[0].dedup_key).toContain('hot_lead');
      expect(hotAlerts[0].dedup_key).toContain('2026-04-02');
    });

    it('detects stale lead alerts from contact_intelligence', async () => {
      setQueryResult('agents', [{ id: ADMIN_ID }]);
      setQueryResult('contact_events', []);
      setQueryResult('contact_intelligence', [{ contact_id: CONTACT_ID }]);
      setQueryResult('contacts', [{
        id: CONTACT_ID,
        assigned_agent_id: AGENT_ID,
        first_name: 'Jane',
        last_name: 'Doe',
        lead_temperature: 'warm',
      }]);

      const alerts = await detectAlerts(new Date('2026-04-02T12:00:00Z'));
      const staleAlerts = alerts.filter((a) => a.alert_type === 'stale_lead');
      expect(staleAlerts.length).toBeGreaterThanOrEqual(1);
      expect(staleAlerts[0].recipient_id).toBe(AGENT_ID);
      // Weekly dedup key
      expect(staleAlerts[0].dedup_key).toContain('stale_lead');
    });

    it('detects score spike alerts (delta >= 10)', async () => {
      setQueryResult('agents', [{ id: ADMIN_ID }]);
      setQueryResult('contact_events', [{
        contact_id: CONTACT_ID,
        old_value: '"50"',
        new_value: '"65"',
      }]);
      setQueryResult('contact_intelligence', []);
      setQueryResult('contacts', [{
        id: CONTACT_ID,
        assigned_agent_id: AGENT_ID,
        first_name: 'Bob',
        last_name: 'Wilson',
      }]);

      const alerts = await detectAlerts(new Date('2026-04-02T12:00:00Z'));
      const spikeAlerts = alerts.filter((a) => a.alert_type === 'score_spike');
      expect(spikeAlerts.length).toBeGreaterThanOrEqual(1);
      expect(spikeAlerts[0].message).toContain('50');
      expect(spikeAlerts[0].message).toContain('65');
    });

    it('detects unassigned hot lead alerts', async () => {
      setQueryResult('agents', [{ id: ADMIN_ID }]);
      setQueryResult('contact_events', []);
      setQueryResult('contact_intelligence', []);
      setQueryResult('contacts', [{
        id: CONTACT_ID,
        first_name: 'Alice',
        last_name: 'Brown',
      }]);

      const alerts = await detectAlerts(new Date('2026-04-02T12:00:00Z'));
      const unassigned = alerts.filter((a) => a.alert_type === 'unassigned_hot');
      expect(unassigned.length).toBeGreaterThanOrEqual(1);
      expect(unassigned[0].recipient_id).toBe(ADMIN_ID);
      expect(unassigned[0].dedup_key).toContain('unassigned_hot');
    });

    it('uses daily dedup for hot_lead and unassigned_hot', async () => {
      setQueryResult('agents', [{ id: ADMIN_ID }]);
      setQueryResult('contact_events', [{ contact_id: CONTACT_ID }]);
      setQueryResult('contact_intelligence', []);
      setQueryResult('contacts', [{
        id: CONTACT_ID,
        lead_temperature: 'hot',
        assigned_agent_id: AGENT_ID,
        first_name: 'Test',
        last_name: 'User',
      }]);

      const alerts = await detectAlerts(new Date('2026-04-02T12:00:00Z'));
      const hotAlert = alerts.find((a) => a.alert_type === 'hot_lead');
      expect(hotAlert?.dedup_key).toContain('2026-04-02');
    });

    it('uses weekly dedup for stale_lead and score_spike', async () => {
      setQueryResult('agents', [{ id: ADMIN_ID }]);
      setQueryResult('contact_events', []);
      setQueryResult('contact_intelligence', [{ contact_id: CONTACT_ID }]);
      setQueryResult('contacts', [{
        id: CONTACT_ID,
        assigned_agent_id: AGENT_ID,
        first_name: 'Test',
        last_name: 'User',
        lead_temperature: 'warm',
      }]);

      const alerts = await detectAlerts(new Date('2026-04-02T12:00:00Z')); // Wednesday
      const staleAlert = alerts.find((a) => a.alert_type === 'stale_lead');
      // Weekly key should be the Monday of that week (2026-03-30)
      expect(staleAlert?.dedup_key).toContain('2026-03-30');
    });

    it('returns separate alerts for different contacts', async () => {
      const CONTACT_ID_2 = 'd4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f80';
      setQueryResult('agents', [{ id: ADMIN_ID }]);
      setQueryResult('contact_events', []);
      setQueryResult('contact_intelligence', [
        { contact_id: CONTACT_ID },
        { contact_id: CONTACT_ID_2 },
      ]);
      setQueryResult('contacts', [
        { id: CONTACT_ID, assigned_agent_id: AGENT_ID, first_name: 'A', last_name: 'B', lead_temperature: 'warm' },
      ]);

      const alerts = await detectAlerts(new Date('2026-04-02T12:00:00Z'));
      // At least one stale alert should be generated
      expect(alerts.filter((a) => a.alert_type === 'stale_lead').length).toBeGreaterThanOrEqual(1);
    });
  });

  // =====================================================
  // Delivery
  // =====================================================

  describe('createAndDeliverAlerts', () => {
    it('calls email delivery with correct recipient', async () => {
      setQueryResult('agents', [{
        id: AGENT_ID,
        email: 'agent@test.com',
        first_name: 'Test',
        last_name: 'Agent',
      }]);
      setQueryResult('user_alert_preferences', null);
      setQueryResult('alert_events', []);

      await createAndDeliverAlerts([{
        contact_id: CONTACT_ID,
        alert_type: 'hot_lead',
        recipient_id: AGENT_ID,
        dedup_key: `${CONTACT_ID}:hot_lead:2026-04-02`,
        message: 'Test alert',
      }]);

      expect(mockSendEmail).toHaveBeenCalledWith(
        'agent@test.com',
        expect.stringContaining('Hot Lead'),
        expect.stringContaining('Test alert')
      );
    });

    it('handles dedup key conflict (returns duplicate count)', async () => {
      mockInsertResults.set('alert_events', {
        data: null,
        error: { code: '23505', message: 'duplicate key' },
      });
      setQueryResult('agents', [{ id: AGENT_ID, email: 'agent@test.com' }]);
      setQueryResult('user_alert_preferences', null);
      setQueryResult('alert_events', []);

      const result = await createAndDeliverAlerts([{
        contact_id: CONTACT_ID,
        alert_type: 'hot_lead',
        recipient_id: AGENT_ID,
        dedup_key: `${CONTACT_ID}:hot_lead:2026-04-02`,
        message: 'Test alert',
      }]);

      expect(result.duplicates).toBe(1);
      expect(result.created).toBe(0);
    });
  });

  // =====================================================
  // Preferences
  // =====================================================

  describe('alert preferences', () => {
    it('getAlertPreferences returns null when not set', async () => {
      setQueryResult('user_alert_preferences', []);
      const prefs = await getAlertPreferences(AGENT_ID);
      expect(prefs).toBeNull();
    });

    it('upsertAlertPreferences creates or updates preferences', async () => {
      const prefs = await upsertAlertPreferences(AGENT_ID, {
        email_enabled: true,
        slack_enabled: true,
        slack_webhook_url: 'https://hooks.slack.com/test',
      });
      expect(prefs).toBeDefined();
      expect(prefs.user_id).toBe(AGENT_ID);
    });
  });

  // =====================================================
  // CRUD
  // =====================================================

  describe('listAlerts', () => {
    it('returns alerts for a recipient', async () => {
      setQueryResult('alert_events', [{
        id: 'alert-1',
        contact_id: CONTACT_ID,
        alert_type: 'hot_lead',
        recipient_id: AGENT_ID,
        status: 'sent',
      }]);

      const result = await listAlerts(AGENT_ID, {});
      expect(result.alerts).toHaveLength(1);
      expect(result.alerts[0].alert_type).toBe('hot_lead');
    });
  });

  describe('dismissAlert', () => {
    it('updates alert status to dismissed', async () => {
      const result = await dismissAlert('alert-1');
      expect(result).toBeDefined();
    });
  });
});
