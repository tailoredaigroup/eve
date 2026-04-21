import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';
import { sendEmail } from '@/lib/services/email-sender';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const service = createServiceClient();

  // Verify ownership
  const { data: agent } = await service
    .from('agents')
    .select('id, email')
    .eq('auth_user_id', user.id)
    .single();

  if (!agent) {
    return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  }

  // Fetch the action with contact email
  const { data: action } = await service
    .from('daily_actions')
    .select('*, contact:contacts!contact_id (email, first_name)')
    .eq('id', id)
    .eq('agent_id', agent.id)
    .single();

  if (!action) {
    return NextResponse.json({ error: 'Action not found' }, { status: 404 });
  }

  if (action.action_type !== 'email') {
    return NextResponse.json({ error: 'Only email actions can be sent' }, { status: 400 });
  }

  const contactEmail = (action.contact as { email: string | null })?.email;
  if (!contactEmail) {
    return NextResponse.json({ error: 'Contact has no email address' }, { status: 400 });
  }

  // Send via Resend
  const result = await sendEmail(
    contactEmail,
    action.message_subject ?? 'A message from New Coast Collective',
    action.message_body,
    { replyTo: agent.email }
  );

  if (!result.success) {
    await service
      .from('daily_actions')
      .update({ status: 'failed', error_message: result.error })
      .eq('id', id);

    return NextResponse.json({ error: result.error, status: 'failed' }, { status: 500 });
  }

  // Mark as sent
  await service
    .from('daily_actions')
    .update({ status: 'sent', sent_at: new Date().toISOString() })
    .eq('id', id);

  // Log to marketing_actions
  await service.from('marketing_actions').insert({
    contact_id: action.contact_id,
    channel: 'email',
    action_type: 'sent',
    campaign_name: 'daily_queue',
    content_summary: action.message_subject,
    metadata: { daily_action_id: id, resend_id: result.messageId },
  });

  return NextResponse.json({ success: true, messageId: result.messageId });
}
