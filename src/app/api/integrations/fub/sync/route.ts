import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { z } from 'zod';
import { syncInbound, syncOutbound } from '@/lib/integrations/fub-sync';

const syncRequestSchema = z.object({
  direction: z.enum(['inbound', 'outbound', 'both']),
  updatedSince: z.string().optional(),
  contactIds: z.array(z.string().uuid()).optional(),
});

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const validation = syncRequestSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid request', details: validation.error.issues },
      { status: 400 }
    );
  }

  const { direction, updatedSince, contactIds } = validation.data;

  try {
    const results = [];

    if (direction === 'inbound' || direction === 'both') {
      results.push(await syncInbound(updatedSince));
    }
    if (direction === 'outbound' || direction === 'both') {
      results.push(await syncOutbound(contactIds));
    }

    return NextResponse.json({ results });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Sync failed' },
      { status: 500 }
    );
  }
}
