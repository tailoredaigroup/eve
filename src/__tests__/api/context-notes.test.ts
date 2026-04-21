import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const USER_ID = 'admin-user-123';
const NOTE_ID = 'note-abc-123';
const CONTACT_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

// Mock auth
const mockGetUser = vi.fn();
vi.mock('@/lib/db/supabase-server', () => ({
  createSupabaseServerClient: () => ({
    auth: { getUser: mockGetUser },
  }),
}));

// Mock admin check
const mockAgentSelectSingle = vi.fn();
vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      if (table === 'agents') {
        return {
          select: () => ({
            eq: () => ({
              single: mockAgentSelectSingle,
            }),
          }),
        };
      }
      return {};
    },
  }),
}));

// Mock context note service
const mockListContextNotes = vi.fn().mockResolvedValue([]);
const mockCreateContextNote = vi.fn().mockResolvedValue({
  id: NOTE_ID,
  entity_type: 'contact',
  entity_id: CONTACT_ID,
  note: 'Test note',
  is_active: true,
  created_by: USER_ID,
  expires_at: null,
  created_at: '2026-04-02T00:00:00Z',
  updated_at: '2026-04-02T00:00:00Z',
});
const mockGetContextNote = vi.fn();
const mockUpdateContextNote = vi.fn();
const mockDeleteContextNote = vi.fn().mockResolvedValue(undefined);

vi.mock('@/lib/services', () => ({
  contextNoteService: {
    listContextNotes: (...args: unknown[]) => mockListContextNotes(...args),
    createContextNote: (...args: unknown[]) => mockCreateContextNote(...args),
    getContextNote: (...args: unknown[]) => mockGetContextNote(...args),
    updateContextNote: (...args: unknown[]) => mockUpdateContextNote(...args),
    deleteContextNote: (...args: unknown[]) => mockDeleteContextNote(...args),
  },
}));

import { GET, POST } from '@/app/api/context-notes/route';
import { GET as GET_ID, PATCH, DELETE } from '@/app/api/context-notes/[id]/route';

function makeRequest(url: string, opts?: { method?: string; headers?: Record<string, string>; body?: string }) {
  return new NextRequest(`http://localhost${url}`, opts);
}

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe('Context Notes API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/context-notes', () => {
    it('returns 401 when not authenticated', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });
      const res = await GET(makeRequest('/api/context-notes?entity_type=contact&entity_id=' + CONTACT_ID));
      expect(res.status).toBe(401);
    });

    it('returns 403 for non-admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelectSingle.mockResolvedValue({ data: { id: 'agent-1', role: 'agent' } });
      const res = await GET(makeRequest('/api/context-notes?entity_type=contact&entity_id=' + CONTACT_ID));
      expect(res.status).toBe(403);
    });

    it('returns 400 when entity_type or entity_id missing', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelectSingle.mockResolvedValue({ data: { id: 'admin-1', role: 'admin' } });
      const res = await GET(makeRequest('/api/context-notes'));
      expect(res.status).toBe(400);
    });

    it('returns notes for admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelectSingle.mockResolvedValue({ data: { id: 'admin-1', role: 'admin' } });
      mockListContextNotes.mockResolvedValue([{ id: NOTE_ID, note: 'Test' }]);

      const res = await GET(
        makeRequest('/api/context-notes?entity_type=contact&entity_id=' + CONTACT_ID)
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toHaveLength(1);
    });
  });

  describe('POST /api/context-notes', () => {
    it('returns 403 for non-admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelectSingle.mockResolvedValue({ data: { id: 'agent-1', role: 'agent' } });

      const res = await POST(makeRequest('/api/context-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity_type: 'contact', entity_id: CONTACT_ID, note: 'Test' }),
      }));
      expect(res.status).toBe(403);
    });

    it('creates note for admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelectSingle.mockResolvedValue({ data: { id: 'admin-1', role: 'admin' } });

      const res = await POST(makeRequest('/api/context-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity_type: 'contact', entity_id: CONTACT_ID, note: 'Test note' }),
      }));
      expect(res.status).toBe(201);
      expect(mockCreateContextNote).toHaveBeenCalledWith(
        expect.objectContaining({
          entity_type: 'contact',
          entity_id: CONTACT_ID,
          note: 'Test note',
          created_by: USER_ID,
        })
      );
    });

    it('returns 400 for empty note', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelectSingle.mockResolvedValue({ data: { id: 'admin-1', role: 'admin' } });

      const res = await POST(makeRequest('/api/context-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity_type: 'contact', entity_id: CONTACT_ID, note: '' }),
      }));
      expect(res.status).toBe(400);
    });
  });

  describe('PATCH /api/context-notes/[id]', () => {
    it('deactivates a note for admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelectSingle.mockResolvedValue({ data: { id: 'admin-1', role: 'admin' } });
      mockUpdateContextNote.mockResolvedValue({ id: NOTE_ID, is_active: false });

      const res = await PATCH(
        makeRequest(`/api/context-notes/${NOTE_ID}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_active: false }),
        }),
        makeParams(NOTE_ID)
      );
      expect(res.status).toBe(200);
      expect(mockUpdateContextNote).toHaveBeenCalledWith(NOTE_ID, { is_active: false });
    });
  });

  describe('DELETE /api/context-notes/[id]', () => {
    it('deletes a note for admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelectSingle.mockResolvedValue({ data: { id: 'admin-1', role: 'admin' } });

      const res = await DELETE(
        makeRequest(`/api/context-notes/${NOTE_ID}`, { method: 'DELETE' }),
        makeParams(NOTE_ID)
      );
      expect(res.status).toBe(200);
      expect(mockDeleteContextNote).toHaveBeenCalledWith(NOTE_ID);
    });

    it('returns 403 for non-admin', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelectSingle.mockResolvedValue({ data: null });

      const res = await DELETE(
        makeRequest(`/api/context-notes/${NOTE_ID}`, { method: 'DELETE' }),
        makeParams(NOTE_ID)
      );
      expect(res.status).toBe(403);
    });
  });

  describe('GET /api/context-notes/[id]', () => {
    it('returns 404 when not found', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
      mockAgentSelectSingle.mockResolvedValue({ data: { id: 'admin-1', role: 'admin' } });
      mockGetContextNote.mockResolvedValue(null);

      const res = await GET_ID(
        makeRequest(`/api/context-notes/${NOTE_ID}`),
        makeParams(NOTE_ID)
      );
      expect(res.status).toBe(404);
    });
  });
});
