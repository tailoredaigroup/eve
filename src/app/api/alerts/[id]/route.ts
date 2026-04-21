import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { alertDismissSchema } from '@/lib/validators/alerts';
import { alertService } from '@/lib/services';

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
  const validation = alertDismissSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid data', details: validation.error.issues },
      { status: 400 }
    );
  }

  try {
    const alert = await alertService.dismissAlert(id);
    return NextResponse.json(alert);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to dismiss alert';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
