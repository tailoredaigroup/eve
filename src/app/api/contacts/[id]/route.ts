import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { contactUpdateSchema } from '@/lib/validators/contacts';
import { contactService, eventService } from '@/lib/services';
import { scoreContactById } from '@/lib/scoring/score-service';
import { requireAdmin } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;

  try {
    const contact = await contactService.getContactById(id);
    if (!contact) {
      return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
    }
    return NextResponse.json(contact);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch contact';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json();
  const validation = contactUpdateSchema.safeParse(body);

  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid update data', details: validation.error.issues },
      { status: 400 }
    );
  }

  try {
    // Only include fields that were actually in the raw request body.
    // Zod's .partial() + .default() injects defaults for missing fields
    // (e.g. tags becomes [] even when not sent), which would wipe data.
    const sentKeys = new Set(Object.keys(body));
    const cleanData: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(validation.data)) {
      if (sentKeys.has(key)) {
        cleanData[key] = value;
      }
    }

    // Set actor context so the DB trigger records who made this change
    await eventService.setActorContext(user.id);

    await contactService.updateContact(
      id,
      cleanData as Parameters<typeof contactService.updateContact>[1]
    );

    // Rescore after update
    try {
      await scoreContactById(id);
    } catch {
      // Scoring failure shouldn't fail update
    }

    // Return full contact with agent relation to keep client state consistent
    const fullContact = await contactService.getContactById(id);
    return NextResponse.json(fullContact);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update contact';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Admin only
  const adminResult = await requireAdmin();
  if ('error' in adminResult) return adminResult.error;

  const { id } = await params;
  const service = createServiceClient();

  try {
    // Fetch full contact snapshot before soft-deleting (for audit recovery)
    const contact = await contactService.getContactById(id);
    if (!contact) {
      return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
    }

    // Soft delete: set is_deleted flag instead of hard delete
    const { error } = await service
      .from('contacts')
      .update({
        is_deleted: true,
        deleted_at: new Date().toISOString(),
        deleted_by: adminResult.auth.user.id,
      })
      .eq('id', id);

    if (error) throw new Error(error.message);

    // Audit: log to contact_events with full snapshot for recovery
    await service.from('contact_events').insert({
      contact_id: id,
      event_type: 'contact_deleted',
      field_name: null,
      old_value: JSON.stringify({ first_name: contact.first_name, last_name: contact.last_name }),
      new_value: null,
      actor_type: 'admin',
      actor_id: adminResult.auth.user.id,
      metadata: {
        contact_snapshot: contact,
        deleted_by_name: `${adminResult.auth.agent.first_name} ${adminResult.auth.agent.last_name}`,
      },
    });

    // Audit log table
    await service.from('audit_log').insert({
      user_id: adminResult.auth.user.id,
      action: 'delete_contact',
      target_ids: [id],
      metadata: {
        contact_name: `${contact.first_name} ${contact.last_name}`,
        deleted_by: `${adminResult.auth.agent.first_name} ${adminResult.auth.agent.last_name}`,
      },
    });

    // Alert other admins
    const { data: otherAdmins } = await service
      .from('agents')
      .select('id')
      .eq('role', 'admin')
      .eq('is_active', true)
      .neq('id', adminResult.auth.agent.id);

    if (otherAdmins && otherAdmins.length > 0) {
      const alertMessage = `${adminResult.auth.agent.first_name} ${adminResult.auth.agent.last_name} deleted contact ${contact.first_name} ${contact.last_name} on ${new Date().toLocaleDateString()}`;
      for (const admin of otherAdmins) {
        await service.from('alerts').insert({
          agent_id: admin.id,
          alert_type: 'admin_action',
          title: 'Contact Deleted',
          message: alertMessage,
          severity: 'warning',
          metadata: { action: 'contact_deleted', contact_id: id },
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete contact';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
