import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/health/route';

describe('Health Check API', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns 200 with status ok when no env vars configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.service).toBe('ncc-clearinghouse');
    expect(body.version).toBe('0.1.0');
    expect(body.timestamp).toBeDefined();
    expect(body.checks.database).toBe('unconfigured');
    expect(body.checks.auth).toBe('unconfigured');
  });

  it('reports auth as configured when Supabase Auth env vars are set', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://test.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test-anon-key');

    const response = await GET();
    const body = await response.json();

    expect(body.checks.auth).toBe('configured');
  });

  it('includes ISO timestamp', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');

    const response = await GET();
    const body = await response.json();

    // Verify timestamp is valid ISO format
    const date = new Date(body.timestamp);
    expect(date.toISOString()).toBe(body.timestamp);
  });
});
