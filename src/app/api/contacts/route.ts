import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { contactInsertSchema, contactFilterSchema } from '@/lib/validators/contacts';
import { contactService, eventService } from '@/lib/services';
import { scoreContactById } from '@/lib/scoring/score-service';

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawFilters: Record<string, unknown> = {};

  for (const [key, value] of searchParams.entries()) {
    if (key === 'tags') {
      rawFilters.tags = value.split(',');
    } else if (['page', 'per_page', 'min_score', 'max_score'].includes(key)) {
      rawFilters[key] = parseInt(value, 10);
    } else {
      rawFilters[key] = value;
    }
  }

  const validation = contactFilterSchema.safeParse(rawFilters);
  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid filters', details: validation.error.issues },
      { status: 400 }
    );
  }

  try {
    const result = await contactService.listContacts(validation.data);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to list contacts';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const validation = contactInsertSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid contact data', details: validation.error.issues },
      { status: 400 }
    );
  }

  try {
    // Set actor context so the DB trigger records who created this contact
    await eventService.setActorContext(user.id);

    const contact = await contactService.createContact(
      validation.data as Parameters<typeof contactService.createContact>[0]
    );

    // Score the new contact
    try {
      await scoreContactById(contact.id);
    } catch {
      // Scoring failure shouldn't fail creation
    }

    return NextResponse.json(contact, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create contact';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
