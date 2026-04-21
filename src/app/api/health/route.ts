import { NextResponse } from 'next/server';

export async function GET() {
  const health = {
    status: 'ok',
    service: 'ncc-clearinghouse',
    version: '0.1.0',
    timestamp: new Date().toISOString(),
    checks: {
      database: 'unconfigured',
      auth: 'unconfigured',
    },
  };

  // Check Supabase connectivity
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/`,
        {
          headers: {
            apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
          },
        }
      );
      health.checks.database = response.ok ? 'connected' : 'error';
    } catch {
      health.checks.database = 'error';
    }
  }

  // Check Supabase Auth
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    health.checks.auth = 'configured';
  }

  const isHealthy = health.checks.database !== 'error';

  return NextResponse.json(health, {
    status: isHealthy ? 200 : 503,
  });
}
