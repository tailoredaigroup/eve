import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { contactService, eventService } from '@/lib/services';
import { z } from 'zod';

const logContactSchema = z.object({
  note: z.string().max(5000).optional(),
});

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
  const body = await request.json().catch(() => ({}));

  const validation = logContactSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid data', details: validation.error.issues },
      { status: 400 }
    );
  }

  try {
    const contact = await contactService.getContactById(id);
    if (!contact) {
      return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
    }

    // Set actor and optional note context for the DB trigger
    await eventService.setActorContext(user.id);
    const hasNote = Boolean(validation.data.note?.trim());
    if (hasNote) {
      await eventService.setNoteContext(validation.data.note!);
    }

    // Update the contact — trigger will create events with note in metadata
    await contactService.updateContact(id, {
      last_agent_contact: new Date().toISOString(),
      total_interactions: (contact.total_interactions ?? 0) + 1,
    });

    // Clear note context so it doesn't leak to subsequent operations
    if (hasNote) {
      await eventService.setNoteContext('');
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to log contact';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
