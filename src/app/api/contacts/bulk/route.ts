import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';
import { z } from 'zod';
import { contactService, eventService } from '@/lib/services';

const bulkActionSchema = z.object({
  contactIds: z.array(z.string().uuid()).min(1, 'Select at least one contact'),
  action: z.enum(['assign_agent', 'add_tag', 'remove_tag', 'change_stage', 'delete', 'export']),
  value: z.string().optional(),
});

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const validation = bulkActionSchema.safeParse(body);

  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid bulk action', details: validation.error.issues },
      { status: 400 }
    );
  }

  const { contactIds, action, value } = validation.data;

  const service = createServiceClient();

  // Admin-only actions require server-side role verification
  if (action === 'delete' || action === 'export') {
    const { data: agent } = await service
      .from('agents')
      .select('id, role, first_name, last_name')
      .eq('auth_user_id', user.id)
      .single();

    if (!agent || agent.role !== 'admin') {
      return NextResponse.json(
        { error: 'Insufficient permissions' },
        { status: 403 }
      );
    }

    // Store agent info for audit logging below
    (service as unknown as Record<string, unknown>).__adminAgent = agent;
  }

  try {
    // Set actor context so the DB trigger records who made bulk changes
    await eventService.setActorContext(user.id);

    let affected = 0;

    switch (action) {
      case 'assign_agent':
        if (!value) {
          return NextResponse.json({ error: 'Agent ID required' }, { status: 400 });
        }
        affected = await contactService.bulkUpdateContacts(contactIds, {
          assigned_agent_id: value,
        });
        break;

      case 'add_tag':
        if (!value) {
          return NextResponse.json({ error: 'Tag value required' }, { status: 400 });
        }
        // Fetch each contact, add tag if not present
        for (const id of contactIds) {
          const contact = await contactService.getContactById(id);
          if (contact && !contact.tags.includes(value)) {
            await contactService.updateContact(id, {
              tags: [...contact.tags, value],
            });
            affected++;
          }
        }
        break;

      case 'remove_tag':
        if (!value) {
          return NextResponse.json({ error: 'Tag value required' }, { status: 400 });
        }
        for (const id of contactIds) {
          const contact = await contactService.getContactById(id);
          if (contact && contact.tags.includes(value)) {
            await contactService.updateContact(id, {
              tags: contact.tags.filter((t) => t !== value),
            });
            affected++;
          }
        }
        break;

      case 'change_stage':
        if (!value) {
          return NextResponse.json({ error: 'Stage value required' }, { status: 400 });
        }
        affected = await contactService.bulkUpdateContacts(contactIds, {
          lead_stage: value as Parameters<typeof contactService.bulkUpdateContacts>[1]['lead_stage'],
        });
        break;

      case 'delete': {
        const adminAgent = (service as unknown as Record<string, unknown>).__adminAgent as { id: string; first_name: string; last_name: string } | undefined;
        // Soft delete: set is_deleted flag
        for (const id of contactIds) {
          const contact = await contactService.getContactById(id);
          if (contact) {
            await service.from('contacts').update({
              is_deleted: true,
              deleted_at: new Date().toISOString(),
              deleted_by: user.id,
            }).eq('id', id);

            // Log each delete to contact_events with snapshot for recovery
            await service.from('contact_events').insert({
              contact_id: id,
              event_type: 'contact_deleted',
              actor_type: 'admin',
              actor_id: user.id,
              metadata: {
                contact_snapshot: contact,
                deleted_by_name: adminAgent ? `${adminAgent.first_name} ${adminAgent.last_name}` : 'admin',
              },
            });

            affected++;
          }
        }
        // Audit log
        await service.from('audit_log').insert({
          user_id: user.id,
          action: 'delete_contacts',
          target_ids: contactIds,
          metadata: {
            count: affected,
            deleted_by: adminAgent ? `${adminAgent.first_name} ${adminAgent.last_name}` : 'admin',
          },
        });

        // Alert other admins
        if (adminAgent) {
          const { data: otherAdmins } = await service
            .from('agents')
            .select('id')
            .eq('role', 'admin')
            .eq('is_active', true)
            .neq('id', adminAgent.id);

          if (otherAdmins && otherAdmins.length > 0) {
            const alertMessage = `${adminAgent.first_name} ${adminAgent.last_name} deleted ${affected} contact(s) on ${new Date().toLocaleDateString()}`;
            for (const admin of otherAdmins) {
              await service.from('alerts').insert({
                agent_id: admin.id,
                alert_type: 'admin_action',
                title: 'Contacts Deleted',
                message: alertMessage,
                severity: 'warning',
                metadata: { action: 'bulk_delete', count: affected },
              });
            }
          }
        }
        break;
      }
    }

    return NextResponse.json({ affected, action });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Bulk action failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
