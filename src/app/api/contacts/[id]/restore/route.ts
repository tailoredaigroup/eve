import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';

/**
 * POST /api/contacts/[id]/restore
 * Admin only: restore a soft-deleted contact.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const result = await requireAdmin();
  if ('error' in result) return result.error;

  const { id } = await params;
  const service = createServiceClient();

  // Fetch the deleted contact (service client bypasses RLS)
  const { data: contact, error: fetchError } = await service
    .from('contacts')
    .select('id, first_name, last_name, is_deleted')
    .eq('id', id)
    .single();

  if (fetchError || !contact) {
    return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
  }

  if (!contact.is_deleted) {
    return NextResponse.json({ error: 'Contact is not deleted' }, { status: 400 });
  }

  const { error } = await service
    .from('contacts')
    .update({
      is_deleted: false,
      deleted_at: null,
      deleted_by: null,
    })
    .eq('id', id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Audit log
  await service.from('audit_log').insert({
    user_id: result.auth.user.id,
    action: 'restore_contact',
    target_ids: [id],
    metadata: {
      contact_name: `${contact.first_name} ${contact.last_name}`,
      restored_by: `${result.auth.agent.first_name} ${result.auth.agent.last_name}`,
    },
  });

  // Log event
  await service.from('contact_events').insert({
    contact_id: id,
    event_type: 'contact_restored',
    actor_type: 'admin',
    actor_id: result.auth.user.id,
    metadata: {
      restored_by_name: `${result.auth.agent.first_name} ${result.auth.agent.last_name}`,
    },
  });

  return NextResponse.json({ success: true });
}
