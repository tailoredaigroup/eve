import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ============================================================
// Shared mocks
// ============================================================

const mockGetUser = vi.fn();
vi.mock('@/lib/db/supabase-server', () => ({
  createSupabaseServerClient: () => ({
    auth: { getUser: mockGetUser },
  }),
}));

const mockAgentSelectSingle = vi.fn();
const mockAgentsList = vi.fn();
const mockAgentUpdate = vi.fn();
const mockAuditInsert = vi.fn().mockResolvedValue({ error: null });
const mockAlertInsert = vi.fn().mockResolvedValue({ error: null });
const mockContactSelectSingle = vi.fn();
const mockContactUpdate = vi.fn();
const mockContactEventInsert = vi.fn().mockResolvedValue({ error: null });

vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      if (table === 'agents') {
        return {
          select: () => ({
            eq: (field: string) => {
              if (field === 'auth_user_id') {
                return { single: mockAgentSelectSingle };
              }
              // role = admin, is_active = true, neq for alert query
              return {
                eq: () => ({
                  neq: () => mockAgentsList,
                  order: () => mockAgentsList,
                }),
                order: () => mockAgentsList,
              };
            },
            order: () => mockAgentsList,
          }),
          update: () => ({
            eq: () => ({
              select: () => ({
                single: mockAgentUpdate,
              }),
            }),
          }),
        };
      }
      if (table === 'contacts') {
        return {
          select: () => ({
            eq: () => ({
              single: mockContactSelectSingle,
            }),
          }),
          update: () => ({
            eq: () => mockContactUpdate,
          }),
        };
      }
      if (table === 'audit_log') {
        return { insert: mockAuditInsert };
      }
      if (table === 'contact_events') {
        return { insert: mockContactEventInsert };
      }
      if (table === 'alerts') {
        return { insert: mockAlertInsert };
      }
      return {
        select: () => ({ eq: () => ({ single: vi.fn().mockResolvedValue({ data: null }) }) }),
        insert: vi.fn().mockResolvedValue({ error: null }),
      };
    },
  }),
}));

// Mock services for contact delete
vi.mock('@/lib/services', () => ({
  contactService: {
    getContactById: vi.fn().mockResolvedValue({
      id: 'contact-1',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@test.com',
    }),
    deleteContact: vi.fn(),
    updateContact: vi.fn(),
  },
  eventService: {
    setActorContext: vi.fn(),
  },
}));

vi.mock('@/lib/scoring/score-service', () => ({
  scoreContactById: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockAlertInsert.mockResolvedValue({ error: null });
  mockAuditInsert.mockResolvedValue({ error: null });
  mockContactEventInsert.mockResolvedValue({ error: null });
  mockAgentsList.mockResolvedValue({ data: [] });
});

// ============================================================
// Agent Management: GET /api/agents/manage
// ============================================================

describe('GET /api/agents/manage', () => {
  let GET: typeof import('@/app/api/agents/manage/route').GET;

  beforeEach(async () => {
    const mod = await import('@/app/api/agents/manage/route');
    GET = mod.GET;
  });

  it('returns 401 for unauthenticated user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns 403 for non-admin agent', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockAgentSelectSingle.mockResolvedValue({
      data: { id: 'agent-1', role: 'agent', first_name: 'Jane', last_name: 'Doe', email: 'jane@test.com' },
    });
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it('returns agent list for admin', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'admin-user' } } });
    mockAgentSelectSingle.mockResolvedValue({
      data: { id: 'admin-1', role: 'admin', first_name: 'Tony', last_name: 'Admin', email: 'tony@test.com' },
    });
    mockAgentsList.mockResolvedValue({
      data: [
        { id: 'admin-1', first_name: 'Tony', last_name: 'Admin', email: 'tony@test.com', role: 'admin', is_active: true, last_login: null, created_at: '2026-01-01' },
        { id: 'agent-1', first_name: 'Jane', last_name: 'Doe', email: 'jane@test.com', role: 'agent', is_active: true, last_login: null, created_at: '2026-02-01' },
      ],
      error: null,
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.agents).toHaveLength(2);
    expect(body.active_count).toBe(2);
  });
});

// ============================================================
// Agent Management: PATCH /api/agents/[id]/manage
// ============================================================

describe('PATCH /api/agents/[id]/manage', () => {
  let PATCH: typeof import('@/app/api/agents/[id]/manage/route').PATCH;

  beforeEach(async () => {
    const mod = await import('@/app/api/agents/[id]/manage/route');
    PATCH = mod.PATCH;
  });

  function makeRequest(body: Record<string, unknown>) {
    return new NextRequest('http://localhost/api/agents/agent-1/manage', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  it('returns 401 for unauthenticated user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await PATCH(makeRequest({ role: 'admin' }), { params: Promise.resolve({ id: 'agent-1' }) });
    expect(res.status).toBe(401);
  });

  it('returns 403 for non-admin', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockAgentSelectSingle.mockResolvedValue({
      data: { id: 'agent-1', role: 'agent', first_name: 'Jane', last_name: 'Doe', email: 'jane@test.com' },
    });
    const res = await PATCH(makeRequest({ role: 'admin' }), { params: Promise.resolve({ id: 'other-agent' }) });
    expect(res.status).toBe(403);
  });

  it('prevents admin from removing their own admin role', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'admin-user' } } });
    mockAgentSelectSingle.mockResolvedValueOnce({
      data: { id: 'admin-1', role: 'admin', first_name: 'Tony', last_name: 'Admin', email: 'tony@test.com' },
    });
    // Second call: fetch target agent (same as admin)
    mockAgentSelectSingle.mockResolvedValueOnce({
      data: { id: 'admin-1', first_name: 'Tony', last_name: 'Admin', email: 'tony@test.com', role: 'admin', is_active: true },
    });

    const res = await PATCH(makeRequest({ role: 'agent' }), { params: Promise.resolve({ id: 'admin-1' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('own admin role');
  });
});

// ============================================================
// Contact Delete: DELETE /api/contacts/[id]
// ============================================================

describe('DELETE /api/contacts/[id]', () => {
  let DELETE: typeof import('@/app/api/contacts/[id]/route').DELETE;

  beforeEach(async () => {
    const mod = await import('@/app/api/contacts/[id]/route');
    DELETE = mod.DELETE;
  });

  function makeDeleteRequest() {
    return new NextRequest('http://localhost/api/contacts/contact-1', {
      method: 'DELETE',
    });
  }

  it('returns 401 for unauthenticated user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await DELETE(makeDeleteRequest(), { params: Promise.resolve({ id: 'contact-1' }) });
    expect(res.status).toBe(401);
  });

  it('returns 403 for agent role', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockAgentSelectSingle.mockResolvedValue({
      data: { id: 'agent-1', role: 'agent', first_name: 'Jane', last_name: 'Doe', email: 'jane@test.com' },
    });
    const res = await DELETE(makeDeleteRequest(), { params: Promise.resolve({ id: 'contact-1' }) });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('permissions');
  });

  it('soft-deletes contact when admin', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'admin-user' } } });
    mockAgentSelectSingle.mockResolvedValue({
      data: { id: 'admin-1', role: 'admin', first_name: 'Tony', last_name: 'Admin', email: 'tony@test.com' },
    });
    mockContactUpdate.mockResolvedValue({ error: null });
    mockAgentsList.mockResolvedValue({ data: [] });

    const res = await DELETE(makeDeleteRequest(), { params: Promise.resolve({ id: 'contact-1' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });
});

// ============================================================
// Export: POST /api/routing/export
// ============================================================

describe('POST /api/routing/export', () => {
  it('returns 403 for agent role', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockAgentSelectSingle.mockResolvedValue({
      data: { id: 'agent-1', role: 'agent', first_name: 'Jane', last_name: 'Doe', email: 'jane@test.com' },
    });

    const { POST } = await import('@/app/api/routing/export/route');
    const req = new NextRequest('http://localhost/api/routing/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: 'email' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });
});

// ============================================================
// Deleted Contacts: GET /api/contacts/deleted
// ============================================================

describe('GET /api/contacts/deleted', () => {
  it('returns 403 for agent role', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockAgentSelectSingle.mockResolvedValue({
      data: { id: 'agent-1', role: 'agent', first_name: 'Jane', last_name: 'Doe', email: 'jane@test.com' },
    });

    const { GET } = await import('@/app/api/contacts/deleted/route');
    const res = await GET();
    expect(res.status).toBe(403);
  });
});

// ============================================================
// Restore: POST /api/contacts/[id]/restore
// ============================================================

describe('POST /api/contacts/[id]/restore', () => {
  it('returns 403 for agent role', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockAgentSelectSingle.mockResolvedValue({
      data: { id: 'agent-1', role: 'agent', first_name: 'Jane', last_name: 'Doe', email: 'jane@test.com' },
    });

    const { POST } = await import('@/app/api/contacts/[id]/restore/route');
    const req = new NextRequest('http://localhost/api/contacts/contact-1/restore', {
      method: 'POST',
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'contact-1' }) });
    expect(res.status).toBe(403);
  });
});
