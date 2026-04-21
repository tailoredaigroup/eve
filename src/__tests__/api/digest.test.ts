import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockRunDigestJob = vi.fn();

vi.mock('@/lib/services', () => ({
  digestService: {
    runDigestJob: (...args: unknown[]) => mockRunDigestJob(...args),
  },
}));

import { POST } from '@/app/api/jobs/generate-digest/route';

describe('POST /api/jobs/generate-digest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns completed on successful generation', async () => {
    mockRunDigestJob.mockResolvedValue({ sent: true, alreadyRan: false, weekStart: '2026-03-30' });

    const res = await POST(new NextRequest('http://localhost/api/jobs/generate-digest', { method: 'POST' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('completed');
    expect(body.sent).toBe(true);
  });

  it('returns already_ran for duplicate run', async () => {
    mockRunDigestJob.mockResolvedValue({ sent: false, alreadyRan: true, weekStart: '2026-03-30' });

    const res = await POST(new NextRequest('http://localhost/api/jobs/generate-digest', { method: 'POST' }));
    const body = await res.json();
    expect(body.status).toBe('already_ran');
  });

  it('returns 500 on failure', async () => {
    mockRunDigestJob.mockRejectedValue(new Error('DB error'));

    const res = await POST(new NextRequest('http://localhost/api/jobs/generate-digest', { method: 'POST' }));
    expect(res.status).toBe(500);
  });
});
