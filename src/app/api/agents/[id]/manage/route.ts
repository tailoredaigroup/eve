import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';
import { z } from 'zod';

const updateAgentSchema = z.object({
  role: z.enum(['admin', 'coordinator', 'agent']).optional(),
  is_active: z.boolean().optional(),
}).refine((data) => data.role !== undefined || data.is_active !== undefined, {
  message: 'At least one of role or is_active must be provided',
});

/**
 * PATCH /api/agents/[id]/manage
 * Admin only: update agent role or active status.
 * Logs the change to audit_log.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const result = await requireAdmin();
  if ('error' in result) return result.error;

  const { id } = await params;
  const body = await request.json();
  const validation = updateAgentSchema.safeParse(body);

  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid update data', details: validation.error.issues },
      { status: 400 }
    );
  }

  const service = createServiceClient();

  // Fetch current agent state
  const { data: target } = await service
    .from('agents')
    .select('id, first_name, last_name, email, role, is_active')
    .eq('id', id)
    .single();

  if (!target) {
    return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  }

  // Prevent admin from deactivating themselves
  if (validation.data.is_active === false && target.id === result.auth.agent.id) {
    return NextResponse.json(
      { error: 'Cannot deactivate your own account' },
      { status: 400 }
    );
  }

  // Prevent admin from removing their own admin role
  if (validation.data.role === 'agent' && target.id === result.auth.agent.id) {
    return NextResponse.json(
      { error: 'Cannot remove your own admin role' },
      { status: 400 }
    );
  }

  const updateData: Record<string, unknown> = {};
  if (validation.data.role !== undefined) updateData.role = validation.data.role;
  if (validation.data.is_active !== undefined) updateData.is_active = validation.data.is_active;

  const { data: updated, error } = await service
    .from('agents')
    .update(updateData)
    .eq('id', id)
    .select('id, first_name, last_name, email, role, is_active, last_login, created_at')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Audit log
  const changes: string[] = [];
  if (validation.data.role && validation.data.role !== target.role) {
    changes.push(`role: ${target.role} → ${validation.data.role}`);
  }
  if (validation.data.is_active !== undefined && validation.data.is_active !== target.is_active) {
    changes.push(`status: ${target.is_active ? 'active' : 'inactive'} → ${validation.data.is_active ? 'active' : 'inactive'}`);
  }

  if (changes.length > 0) {
    await service.from('audit_log').insert({
      user_id: result.auth.user.id,
      action: 'agent_updated',
      target_ids: [id],
      metadata: {
        agent_name: `${target.first_name} ${target.last_name}`,
        changes,
        updated_by: `${result.auth.agent.first_name} ${result.auth.agent.last_name}`,
      },
    });

    // Alert other admins
    const { data: otherAdmins } = await service
      .from('agents')
      .select('id, email, first_name')
      .eq('role', 'admin')
      .eq('is_active', true)
      .neq('id', result.auth.agent.id);

    if (otherAdmins && otherAdmins.length > 0) {
      const alertMessage = `${result.auth.agent.first_name} ${result.auth.agent.last_name} updated agent ${target.first_name} ${target.last_name}: ${changes.join(', ')}`;
      for (const admin of otherAdmins) {
        await service.from('alerts').insert({
          agent_id: admin.id,
          alert_type: 'admin_action',
          title: 'Agent Updated',
          message: alertMessage,
          severity: 'info',
          metadata: { action: 'agent_updated', target_agent_id: id },
        });
      }
    }
  }

  return NextResponse.json(updated);
}
