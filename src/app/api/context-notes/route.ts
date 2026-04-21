import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';
import { contextNoteCreateSchema } from '@/lib/validators/context-notes';
import { contextNoteService } from '@/lib/services';

async function requireAdmin(user: { id: string }) {
  const supabase = createServiceClient();
  const { data: agent } = await supabase
    .from('agents')
    .select('id, role')
    .eq('auth_user_id', user.id)
    .single();
  return agent?.role === 'admin' ? agent : null;
}

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = await requireAdmin(user);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const entityType = searchParams.get('entity_type');
  const entityId = searchParams.get('entity_id');
  const includeInactive = searchParams.get('include_inactive') === 'true';

  if (!entityType || !entityId) {
    return NextResponse.json(
      { error: 'entity_type and entity_id are required' },
      { status: 400 }
    );
  }

  try {
    const notes = await contextNoteService.listContextNotes(
      entityType,
      entityId,
      includeInactive
    );
    return NextResponse.json(notes);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to list context notes';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = await requireAdmin(user);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const body = await request.json();
  const validation = contextNoteCreateSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid data', details: validation.error.issues },
      { status: 400 }
    );
  }

  try {
    const note = await contextNoteService.createContextNote({
      ...validation.data,
      created_by: user.id,
      is_active: true,
      expires_at: validation.data.expires_at ?? null,
    });
    return NextResponse.json(note, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create context note';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
