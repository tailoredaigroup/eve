import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const CONTACT_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const USER_ID = 'user-abc-123';

const mockEvents = [
  {
    id: 'evt-1',
    contact_id: CONTACT_ID,
    event_type: 'stage_change',
    field_name: 'lead_stage',
    old_value: '"new"',
    new_value: '"engaged"',
    metadata: {},
    actor_type: 'agent',
    actor_id: USER_ID,
    created_at: '2026-04-01T12:00:00Z',
  },
];

// Mock auth
const mockGetUser = vi.fn();
vi.mock('@/lib/db/supabase-server', () => ({
  createSupabaseServerClient: () => ({
    auth: { getUser: mockGetUser },
  }),
}));

// Mock event service
const mockGetEventsForContact = vi.fn();
vi.mock('@/lib/services', () => ({
  eventService: {
    getEventsForContact: (...args: unknown[]) => mockGetEventsForContact(...args),
  },
}));

import { GET } from '@/app/api/contacts/[id]/events/route';

function makeRequest(id: string, query = '') {
  return new NextRequest(`http://localhost/api/contacts/${id}/events${query ? '?' + query : ''}`);
}

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe('GET /api/contacts/[id]/events', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetEventsForContact.mockResolvedValue({ events: mockEvents, total: 1 });
  });

  it('returns 401 when not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await GET(makeRequest(CONTACT_ID), makeParams(CONTACT_ID));
    expect(res.status).toBe(401);
  });

  it('returns events for authenticated user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

    const res = await GET(makeRequest(CONTACT_ID), makeParams(CONTACT_ID));
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.events).toHaveLength(1);
    expect(body.total).toBe(1);
    expect(body.events[0].event_type).toBe('stage_change');
  });

  it('passes contact_id to service', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

    await GET(makeRequest(CONTACT_ID), makeParams(CONTACT_ID));
    expect(mockGetEventsForContact).toHaveBeenCalledWith(
      expect.objectContaining({ contact_id: CONTACT_ID })
    );
  });

  it('passes event_type filter from query string', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

    await GET(makeRequest(CONTACT_ID, 'event_type=stage_change'), makeParams(CONTACT_ID));
    expect(mockGetEventsForContact).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: 'stage_change' })
    );
  });

  it('passes pagination from query string', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

    await GET(makeRequest(CONTACT_ID, 'limit=10&offset=20'), makeParams(CONTACT_ID));
    expect(mockGetEventsForContact).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 10, offset: 20 })
    );
  });

  it('uses default pagination when not specified', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

    await GET(makeRequest(CONTACT_ID), makeParams(CONTACT_ID));
    expect(mockGetEventsForContact).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 50, offset: 0 })
    );
  });

  it('returns 400 for invalid limit', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });

    const res = await GET(makeRequest(CONTACT_ID, 'limit=999'), makeParams(CONTACT_ID));
    expect(res.status).toBe(400);
  });

  it('returns 500 when service throws', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockGetEventsForContact.mockRejectedValue(new Error('DB failure'));

    const res = await GET(makeRequest(CONTACT_ID), makeParams(CONTACT_ID));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('DB failure');
  });

  it('returns empty events array when none exist', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockGetEventsForContact.mockResolvedValue({ events: [], total: 0 });

    const res = await GET(makeRequest(CONTACT_ID), makeParams(CONTACT_ID));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.events).toEqual([]);
    expect(body.total).toBe(0);
  });
});
