import { NextResponse, type NextRequest } from 'next/server';
import { requireAuth } from '@/lib/permissions';
import { searchSessions } from '@/lib/search/session-search';
import { isFeatureEnabled } from '@/lib/feature-flags';

export async function GET(request: NextRequest) {
  if (!isFeatureEnabled('session_search')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAuth();
  if ('error' in result) return result.error;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q');
  const agentId = searchParams.get('agent_id');

  if (!q || q.trim().length === 0) {
    return NextResponse.json({ error: 'Query parameter "q" is required' }, { status: 400 });
  }

  // Agents can only search their own sessions unless admin
  const searchAgentId = result.auth.agent.role === 'admin' && agentId
    ? agentId
    : result.auth.agent.id;

  const results = await searchSessions(q, searchAgentId, 20);

  return NextResponse.json({ results, query: q });
}
