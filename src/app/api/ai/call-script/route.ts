import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { z } from 'zod';
import { createServiceClient } from '@/lib/db/supabase-client';
import { generateCallScript } from '@/lib/ai/call-script';
import type { Contact } from '@/types';

const scriptSchema = z.object({
  contactId: z.string().uuid(),
  agentName: z.string().min(1),
});

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const validation = scriptSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const serviceClient = createServiceClient();
  const { data: contact } = await serviceClient
    .from('contacts')
    .select('*')
    .eq('id', validation.data.contactId)
    .or('is_deleted.eq.false,is_deleted.is.null')
    .single();

  if (!contact) return NextResponse.json({ error: 'Contact not found' }, { status: 404 });

  try {
    const result = await generateCallScript(
      contact as Contact,
      validation.data.agentName,
      user.id
    );

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: message, aiGenerated: false }, { status: 500 });
  }
}
