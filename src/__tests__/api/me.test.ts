import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock supabase-server (auth)
const mockGetUser = vi.fn();
vi.mock('@/lib/db/supabase-server', () => ({
  createSupabaseServerClient: () => ({
    auth: { getUser: mockGetUser },
  }),
}));

// Mock supabase-client (service)
const mockSelectSingle = vi.fn();
vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          single: mockSelectSingle,
        }),
      }),
    }),
  }),
}));

import { GET } from '@/app/api/me/route';

describe('GET /api/me', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns 404 when agent profile not found', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockSelectSingle.mockResolvedValue({ data: null, error: { code: 'PGRST116' } });
    const res = await GET();
    expect(res.status).toBe(404);
  });

  it('returns agent profile for authenticated user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockSelectSingle.mockResolvedValue({
      data: {
        id: 'agent-1',
        first_name: 'Maria',
        last_name: 'Testman',
        email: 'maria@ncc.com',
        role: 'admin',
      },
      error: null,
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.role).toBe('admin');
    expect(body.first_name).toBe('Maria');
  });

  it('returns agent role for non-admin user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-2' } } });
    mockSelectSingle.mockResolvedValue({
      data: {
        id: 'agent-2',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@ncc.com',
        role: 'agent',
      },
      error: null,
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.role).toBe('agent');
  });
});
