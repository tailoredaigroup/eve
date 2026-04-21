import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { intelligenceService } from '@/lib/services';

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
    const intelligence = await intelligenceService.getContactIntelligence(id);
    if (!intelligence) {
      return NextResponse.json(
        { error: 'No intelligence data available. Run the nightly job first.' },
        { status: 404 }
      );
    }
    return NextResponse.json(intelligence);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch intelligence';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
