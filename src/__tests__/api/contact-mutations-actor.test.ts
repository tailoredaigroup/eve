import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const CONTACT_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const USER_ID = 'user-abc-123';

// Track setActorContext calls
const mockSetActorContext = vi.fn().mockResolvedValue(undefined);

// Mock auth
const mockGetUser = vi.fn();
vi.mock('@/lib/db/supabase-server', () => ({
  createSupabaseServerClient: () => ({
    auth: { getUser: mockGetUser },
  }),
}));

// Mock supabase-client for bulk route
vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      if (table === 'agents') {
        return {
          select: () => ({
            eq: () => ({
              single: vi.fn().mockResolvedValue({ data: { id: 'agent-1', role: 'admin' } }),
            }),
          }),
        };
      }
      if (table === 'audit_log') {
        return { insert: vi.fn().mockResolvedValue({ error: null }) };
      }
      return {
        select: () => ({ eq: () => ({ single: vi.fn().mockResolvedValue({ data: null, error: null }) }) }),
      };
    },
  }),
}));

// Mock services — track call order
const callOrder: string[] = [];

const mockUpdateContact = vi.fn().mockImplementation(() => {
  callOrder.push('updateContact');
  return Promise.resolve({ id: CONTACT_ID });
});
const mockCreateContact = vi.fn().mockImplementation(() => {
  callOrder.push('createContact');
  return Promise.resolve({ id: CONTACT_ID });
});
const mockDeleteContact = vi.fn().mockImplementation(() => {
  callOrder.push('deleteContact');
  return Promise.resolve();
});
const mockGetContactById = vi.fn().mockResolvedValue({
  id: CONTACT_ID,
  first_name: 'Test',
  last_name: 'User',
  tags: ['existing-tag'],
});

vi.mock('@/lib/services', () => ({
  contactService: {
    updateContact: (...args: unknown[]) => mockUpdateContact(...args),
    createContact: (...args: unknown[]) => mockCreateContact(...args),
    deleteContact: (...args: unknown[]) => mockDeleteContact(...args),
    getContactById: (...args: unknown[]) => mockGetContactById(...args),
    bulkUpdateContacts: vi.fn().mockResolvedValue(1),
  },
  eventService: {
    setActorContext: (...args: unknown[]) => {
      callOrder.push('setActorContext');
      return mockSetActorContext(...args);
    },
  },
}));

// Mock scoring
vi.mock('@/lib/scoring/score-service', () => ({
  scoreContactById: vi.fn().mockResolvedValue(undefined),
}));

// Mock validators
vi.mock('@/lib/validators/contacts', () => ({
  contactUpdateSchema: {
    safeParse: (data: unknown) => ({ success: true, data }),
  },
  contactInsertSchema: {
    safeParse: (data: unknown) => ({ success: true, data }),
  },
  contactFilterSchema: {
    safeParse: (data: unknown) => ({ success: true, data }),
  },
}));

describe('Actor context is set before contact mutations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    callOrder.length = 0;
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
  });

  it('PATCH /api/contacts/[id] sets actor context before updateContact', async () => {
    const { PATCH } = await import('@/app/api/contacts/[id]/route');

    const req = new NextRequest(`http://localhost/api/contacts/${CONTACT_ID}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_stage: 'engaged' }),
    });

    await PATCH(req, { params: Promise.resolve({ id: CONTACT_ID }) });

    expect(mockSetActorContext).toHaveBeenCalledWith(USER_ID);
    // setActorContext must be called BEFORE updateContact
    const setIdx = callOrder.indexOf('setActorContext');
    const updateIdx = callOrder.indexOf('updateContact');
    expect(setIdx).toBeLessThan(updateIdx);
  });

  it('DELETE /api/contacts/[id] sets actor context before deleteContact', async () => {
    const { DELETE } = await import('@/app/api/contacts/[id]/route');

    const req = new NextRequest(`http://localhost/api/contacts/${CONTACT_ID}`, {
      method: 'DELETE',
    });

    await DELETE(req, { params: Promise.resolve({ id: CONTACT_ID }) });

    expect(mockSetActorContext).toHaveBeenCalledWith(USER_ID);
    const setIdx = callOrder.indexOf('setActorContext');
    const deleteIdx = callOrder.indexOf('deleteContact');
    expect(setIdx).toBeLessThan(deleteIdx);
  });

  it('POST /api/contacts sets actor context before createContact', async () => {
    const { POST } = await import('@/app/api/contacts/route');

    const req = new NextRequest('http://localhost/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: 'Test',
        last_name: 'User',
        original_source: 'manual',
      }),
    });

    await POST(req);

    expect(mockSetActorContext).toHaveBeenCalledWith(USER_ID);
    const setIdx = callOrder.indexOf('setActorContext');
    const createIdx = callOrder.indexOf('createContact');
    expect(setIdx).toBeLessThan(createIdx);
  });
});
