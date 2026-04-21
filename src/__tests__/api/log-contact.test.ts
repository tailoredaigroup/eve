import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const CONTACT_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const USER_ID = 'user-abc-123';

// Mock auth
const mockGetUser = vi.fn();
vi.mock('@/lib/db/supabase-server', () => ({
  createSupabaseServerClient: () => ({
    auth: { getUser: mockGetUser },
  }),
}));

// Track function calls
const mockSetActorContext = vi.fn().mockResolvedValue(undefined);
const mockSetNoteContext = vi.fn().mockResolvedValue(undefined);
const mockGetContactById = vi.fn();
const mockUpdateContact = vi.fn().mockResolvedValue({ id: CONTACT_ID });

vi.mock('@/lib/services', () => ({
  contactService: {
    getContactById: (...args: unknown[]) => mockGetContactById(...args),
    updateContact: (...args: unknown[]) => mockUpdateContact(...args),
  },
  eventService: {
    setActorContext: (...args: unknown[]) => mockSetActorContext(...args),
    setNoteContext: (...args: unknown[]) => mockSetNoteContext(...args),
  },
}));

import { POST } from '@/app/api/contacts/[id]/log-contact/route';

function makeRequest(id: string, body: Record<string, unknown> = {}) {
  return new NextRequest(`http://localhost/api/contacts/${id}/log-contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe('POST /api/contacts/[id]/log-contact', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetContactById.mockResolvedValue({
      id: CONTACT_ID,
      first_name: 'Test',
      last_name: 'User',
      total_interactions: 5,
    });
  });

  it('returns 401 when not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await POST(makeRequest(CONTACT_ID), makeParams(CONTACT_ID));
    expect(res.status).toBe(401);
  });

  it('returns 404 when contact not found', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockGetContactById.mockResolvedValue(null);

    const res = await POST(makeRequest(CONTACT_ID), makeParams(CONTACT_ID));
    expect(res.status).toBe(404);
  });

  it('logs contact without note', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

    const res = await POST(makeRequest(CONTACT_ID, {}), makeParams(CONTACT_ID));
    expect(res.status).toBe(200);
    expect(mockSetActorContext).toHaveBeenCalledWith(USER_ID);
    expect(mockSetNoteContext).not.toHaveBeenCalled();
    expect(mockUpdateContact).toHaveBeenCalledWith(
      CONTACT_ID,
      expect.objectContaining({
        total_interactions: 6,
      })
    );
  });

  it('logs contact with note and sets note context', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

    const res = await POST(
      makeRequest(CONTACT_ID, { note: 'Not selling, renovating kitchen' }),
      makeParams(CONTACT_ID)
    );
    expect(res.status).toBe(200);
    expect(mockSetNoteContext).toHaveBeenCalledWith('Not selling, renovating kitchen');
    // Should clear note context after update
    expect(mockSetNoteContext).toHaveBeenCalledWith('');
  });

  it('clears note context after successful update', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

    await POST(
      makeRequest(CONTACT_ID, { note: 'Some note' }),
      makeParams(CONTACT_ID)
    );

    // setNoteContext should be called twice: once with the note, once to clear
    expect(mockSetNoteContext).toHaveBeenCalledTimes(2);
    expect(mockSetNoteContext).toHaveBeenNthCalledWith(1, 'Some note');
    expect(mockSetNoteContext).toHaveBeenNthCalledWith(2, '');
  });

  it('increments total_interactions from current value', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockGetContactById.mockResolvedValue({
      id: CONTACT_ID,
      total_interactions: 10,
    });

    await POST(makeRequest(CONTACT_ID, {}), makeParams(CONTACT_ID));
    expect(mockUpdateContact).toHaveBeenCalledWith(
      CONTACT_ID,
      expect.objectContaining({
        total_interactions: 11,
      })
    );
  });

  it('sets last_agent_contact to current timestamp', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    const before = new Date().toISOString();

    await POST(makeRequest(CONTACT_ID, {}), makeParams(CONTACT_ID));

    const updateCall = mockUpdateContact.mock.calls[0][1];
    const timestamp = updateCall.last_agent_contact;
    expect(timestamp).toBeDefined();
    expect(new Date(timestamp).getTime()).toBeGreaterThanOrEqual(new Date(before).getTime());
  });

  it('handles empty string note as no note', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

    await POST(makeRequest(CONTACT_ID, { note: '  ' }), makeParams(CONTACT_ID));
    // Trimmed empty string should not call setNoteContext
    expect(mockSetNoteContext).not.toHaveBeenCalled();
  });
});
