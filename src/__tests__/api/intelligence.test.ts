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

// Mock intelligence service
const mockRunJob = vi.fn();
const mockGetIntelligence = vi.fn();

vi.mock('@/lib/services', () => ({
  intelligenceService: {
    runIntelligenceJob: (...args: unknown[]) => mockRunJob(...args),
    getContactIntelligence: (...args: unknown[]) => mockGetIntelligence(...args),
  },
}));

import { POST } from '@/app/api/jobs/compute-intelligence/route';
import { GET } from '@/app/api/contacts/[id]/intelligence/route';

describe('POST /api/jobs/compute-intelligence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns completed status on first run', async () => {
    mockRunJob.mockResolvedValue({ processed: 100, alreadyRan: false });

    const res = await POST(new NextRequest('http://localhost/api/jobs/compute-intelligence', { method: 'POST' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('completed');
    expect(body.records_processed).toBe(100);
  });

  it('returns already_ran status on duplicate run', async () => {
    mockRunJob.mockResolvedValue({ processed: 100, alreadyRan: true });

    const res = await POST(new NextRequest('http://localhost/api/jobs/compute-intelligence', { method: 'POST' }));
    const body = await res.json();
    expect(body.status).toBe('already_ran');
    expect(body.records_processed).toBe(100);
  });

  it('returns 500 on job failure', async () => {
    mockRunJob.mockRejectedValue(new Error('DB connection failed'));

    const res = await POST(new NextRequest('http://localhost/api/jobs/compute-intelligence', { method: 'POST' }));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain('DB connection failed');
  });
});

describe('GET /api/contacts/[id]/intelligence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await GET(
      new NextRequest(`http://localhost/api/contacts/${CONTACT_ID}/intelligence`),
      { params: Promise.resolve({ id: CONTACT_ID }) }
    );
    expect(res.status).toBe(401);
  });

  it('returns intelligence data for authenticated user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockGetIntelligence.mockResolvedValue({
      contact_id: CONTACT_ID,
      score_trajectory: 'rising',
      needs_attention: false,
      is_stale: false,
    });

    const res = await GET(
      new NextRequest(`http://localhost/api/contacts/${CONTACT_ID}/intelligence`),
      { params: Promise.resolve({ id: CONTACT_ID }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.score_trajectory).toBe('rising');
  });

  it('returns 404 when no intelligence data exists', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockGetIntelligence.mockResolvedValue(null);

    const res = await GET(
      new NextRequest(`http://localhost/api/contacts/${CONTACT_ID}/intelligence`),
      { params: Promise.resolve({ id: CONTACT_ID }) }
    );
    expect(res.status).toBe(404);
  });
});
