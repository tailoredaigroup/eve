import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// Mock supabase-server (auth)
const mockGetUser = vi.fn();
vi.mock('@/lib/db/supabase-server', () => ({
  createSupabaseServerClient: () => ({
    auth: { getUser: mockGetUser },
  }),
}));

// Mock supabase-client (service)
const mockSelectSingle = vi.fn();
const mockAuditInsert = vi.fn().mockResolvedValue({ error: null });
const mockContactUpdate = vi.fn().mockResolvedValue({ error: null });
const mockContactEventInsert = vi.fn().mockResolvedValue({ error: null });
const mockAlertInsert = vi.fn().mockResolvedValue({ error: null });
const mockAgentsSelect = vi.fn().mockResolvedValue({ data: [] });

vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      if (table === 'agents') {
        return {
          select: () => ({
            eq: (field: string, value: unknown) => {
              if (field === 'auth_user_id') {
                return { single: mockSelectSingle };
              }
              // Chain for role + is_active + neq (alert query)
              return {
                eq: () => ({
                  neq: () => mockAgentsSelect,
                }),
              };
            },
          }),
        };
      }
      if (table === 'audit_log') {
        return { insert: mockAuditInsert };
      }
      if (table === 'contacts') {
        return {
          update: () => ({
            eq: () => mockContactUpdate,
          }),
        };
      }
      if (table === 'contact_events') {
        return { insert: mockContactEventInsert };
      }
      if (table === 'alerts') {
        return { insert: mockAlertInsert };
      }
      return {
        select: () => ({ eq: () => ({ single: vi.fn().mockResolvedValue({ data: null, error: null }) }) }),
        update: () => ({ in: () => ({ select: vi.fn().mockResolvedValue({ data: [], error: null }) }) }),
        insert: vi.fn().mockResolvedValue({ error: null }),
      };
    },
  }),
}));

// Mock contact service
const mockGetContactById = vi.fn();
vi.mock('@/lib/services', () => ({
  contactService: {
    deleteContact: vi.fn().mockResolvedValue(undefined),
    bulkUpdateContacts: vi.fn().mockResolvedValue(1),
    getContactById: (...args: unknown[]) => mockGetContactById(...args),
    updateContact: vi.fn().mockResolvedValue({}),
  },
  eventService: {
    setActorContext: vi.fn().mockResolvedValue(undefined),
  },
}));

import { POST } from '@/app/api/contacts/bulk/route';

const CONTACT_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const CONTACT_ID_2 = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e';

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/contacts/bulk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/contacts/bulk - delete action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuditInsert.mockResolvedValue({ error: null });
    mockContactUpdate.mockResolvedValue({ error: null });
    mockContactEventInsert.mockResolvedValue({ error: null });
    mockAlertInsert.mockResolvedValue({ error: null });
    mockGetContactById.mockResolvedValue({
      id: CONTACT_ID,
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
    });
  });

  it('returns 401 when not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await POST(makeRequest({
      contactIds: [CONTACT_ID],
      action: 'delete',
    }));
    expect(res.status).toBe(401);
  });

  it('returns 403 when non-admin tries to delete', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockSelectSingle.mockResolvedValue({ data: { id: 'agent-1', role: 'agent' } });

    const res = await POST(makeRequest({
      contactIds: [CONTACT_ID],
      action: 'delete',
    }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('permissions');
  });

  it('returns 403 when agent record not found', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'orphan-user' } } });
    mockSelectSingle.mockResolvedValue({ data: null });

    const res = await POST(makeRequest({
      contactIds: [CONTACT_ID],
      action: 'delete',
    }));
    expect(res.status).toBe(403);
  });

  it('soft-deletes contacts and creates audit log when admin', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'admin-user' } } });
    mockSelectSingle.mockResolvedValue({
      data: { id: 'admin-agent', role: 'admin', first_name: 'Tony', last_name: 'Admin' },
    });

    const res = await POST(makeRequest({
      contactIds: [CONTACT_ID, CONTACT_ID_2],
      action: 'delete',
    }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.affected).toBe(2);
    expect(body.action).toBe('delete');

    // Verify audit log
    expect(mockAuditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'admin-user',
        action: 'delete_contacts',
        target_ids: [CONTACT_ID, CONTACT_ID_2],
      })
    );
  });

  it('returns 403 when non-admin tries to export', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockSelectSingle.mockResolvedValue({ data: { id: 'agent-1', role: 'agent' } });

    const res = await POST(makeRequest({
      contactIds: [CONTACT_ID],
      action: 'export',
    }));
    expect(res.status).toBe(403);
  });

  it('does not check admin role for non-delete/export actions', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });

    const res = await POST(makeRequest({
      contactIds: [CONTACT_ID],
      action: 'change_stage',
      value: 'engaged',
    }));

    // Should not check admin role
    expect(mockSelectSingle).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
  });
});
