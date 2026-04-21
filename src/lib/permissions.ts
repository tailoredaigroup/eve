import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';
import type { Agent } from '@/types';

export interface AuthenticatedAgent {
  user: { id: string; email?: string };
  agent: Pick<Agent, 'id' | 'role' | 'first_name' | 'last_name' | 'email'>;
}

/**
 * Get the authenticated user and their agent record.
 * Returns null if not authenticated or no agent record found.
 * Falls back to email lookup if auth_user_id hasn't been backfilled yet.
 */
export async function getAuthenticatedAgent(): Promise<AuthenticatedAgent | null> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const service = createServiceClient();

  // Primary lookup by auth_user_id
  let { data: agent } = await service
    .from('agents')
    .select('id, first_name, last_name, email, role')
    .eq('auth_user_id', user.id)
    .single();

  // Fallback: match by email if auth_user_id wasn't backfilled (matches /api/me logic)
  if (!agent && user.email) {
    const { data: fallback } = await service
      .from('agents')
      .select('id, first_name, last_name, email, role')
      .eq('email', user.email)
      .single();

    if (fallback) {
      agent = fallback;
      // Backfill auth_user_id so future lookups work directly
      await service
        .from('agents')
        .update({ auth_user_id: user.id })
        .eq('id', agent.id);
    }
  }

  if (!agent) return null;
  return { user, agent: agent as AuthenticatedAgent['agent'] };
}

/**
 * Require authentication. Returns 401 response if not authenticated.
 */
export async function requireAuth(): Promise<
  { auth: AuthenticatedAgent } | { error: NextResponse }
> {
  const auth = await getAuthenticatedAgent();
  if (!auth) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  return { auth };
}

/**
 * Require admin role. Returns 401 if not authenticated, 403 if not admin.
 */
export async function requireAdmin(): Promise<
  { auth: AuthenticatedAgent } | { error: NextResponse }
> {
  const result = await requireAuth();
  if ('error' in result) return result;
  if (result.auth.agent.role !== 'admin') {
    return {
      error: NextResponse.json(
        { error: 'Insufficient permissions' },
        { status: 403 }
      ),
    };
  }
  return result;
}

/**
 * Require admin or coordinator role.
 */
export async function requireAdminOrCoordinator(): Promise<
  { auth: AuthenticatedAgent } | { error: NextResponse }
> {
  const result = await requireAuth();
  if ('error' in result) return result;
  if (result.auth.agent.role !== 'admin' && result.auth.agent.role !== 'coordinator') {
    return {
      error: NextResponse.json(
        { error: 'Insufficient permissions' },
        { status: 403 }
      ),
    };
  }
  return result;
}

/**
 * Check if an agent is a realtor (assignable, appears on performance views).
 * This is determined by the is_realtor flag, not the role column.
 */
export function isRealtor(agent: { is_realtor?: boolean }): boolean {
  return agent.is_realtor === true;
}
