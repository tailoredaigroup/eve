import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceClient } from '@/lib/db/supabase-client';
import { exportByChannel } from '@/lib/routing/export-engine';
import { marketingChannelSchema } from '@/lib/validators/contacts';
import { requireAdmin } from '@/lib/permissions';
import type { Contact, MarketingChannel } from '@/types';

const exportSchema = z.object({
  channel: marketingChannelSchema,
  contactIds: z.array(z.string().uuid()).optional(),
  tags: z.array(z.string()).optional(),
  segments: z.array(z.string()).optional(),
  lead_temperature: z.string().optional(),
});

export async function POST(request: NextRequest) {
  // Admin only: agents cannot export contact data
  const adminResult = await requireAdmin();
  if ('error' in adminResult) return adminResult.error;

  const body = await request.json();
  const validation = exportSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid export request', details: validation.error.issues },
      { status: 400 }
    );
  }

  const { channel, contactIds, tags, lead_temperature } = validation.data;
  const serviceClient = createServiceClient();

  try {
    let query = serviceClient.from('contacts').select('*').or('is_deleted.eq.false,is_deleted.is.null');

    if (contactIds && contactIds.length > 0) {
      query = query.in('id', contactIds);
    }
    if (tags && tags.length > 0) {
      query = query.overlaps('tags', tags);
    }
    if (lead_temperature) {
      query = query.eq('lead_temperature', lead_temperature);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const contacts = (data ?? []) as Contact[];
    const result = exportByChannel(contacts, channel as MarketingChannel);

    // Log the export to marketing_actions
    await serviceClient.from('marketing_actions').insert({
      contact_id: contacts[0]?.id ?? '00000000-0000-0000-0000-000000000000',
      channel,
      action_type: 'exported',
      campaign_name: `${channel} export`,
      content_summary: `Exported ${result.contactCount} contacts`,
      metadata: {
        filename: result.filename,
        contact_count: result.contactCount,
        exported_by: adminResult.auth.user.id,
      },
    });

    // Audit log for export
    await serviceClient.from('audit_log').insert({
      user_id: adminResult.auth.user.id,
      action: 'export_contacts',
      target_ids: contacts.map((c) => c.id).slice(0, 100),
      metadata: {
        channel,
        contact_count: result.contactCount,
        filename: result.filename,
        exported_by: `${adminResult.auth.agent.first_name} ${adminResult.auth.agent.last_name}`,
      },
    });

    // Log to contact_events for audit trail
    await serviceClient.from('contact_events').insert({
      contact_id: contacts[0]?.id ?? '00000000-0000-0000-0000-000000000000',
      event_type: 'export',
      actor_type: 'admin',
      actor_id: adminResult.auth.user.id,
      metadata: {
        channel,
        contact_count: result.contactCount,
        exported_by_name: `${adminResult.auth.agent.first_name} ${adminResult.auth.agent.last_name}`,
      },
    });

    // Alert other admins about the export
    const { data: otherAdmins } = await serviceClient
      .from('agents')
      .select('id')
      .eq('role', 'admin')
      .eq('is_active', true)
      .neq('id', adminResult.auth.agent.id);

    if (otherAdmins && otherAdmins.length > 0) {
      const alertMessage = `${adminResult.auth.agent.first_name} ${adminResult.auth.agent.last_name} exported ${result.contactCount} contacts on ${new Date().toLocaleDateString()}`;
      for (const admin of otherAdmins) {
        await serviceClient.from('alerts').insert({
          agent_id: admin.id,
          alert_type: 'admin_action',
          title: 'Contact Export',
          message: alertMessage,
          severity: 'info',
          metadata: { action: 'export', channel, contact_count: result.contactCount },
        });
      }
    }

    return NextResponse.json({
      csv: result.csv,
      filename: result.filename,
      contactCount: result.contactCount,
      channel: result.channel,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Export failed' },
      { status: 500 }
    );
  }
}
