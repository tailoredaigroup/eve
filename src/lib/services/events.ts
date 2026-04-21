import { createServiceClient } from '@/lib/db/supabase-client';
import type { ContactEvent } from '@/types';

const TABLE = 'contact_events';

export interface EventFilterInput {
  contact_id: string;
  event_type?: string;
  limit?: number;
  offset?: number;
}

/**
 * Set the actor context for the current transaction.
 * Must be called before any contact mutation so the trigger
 * records the correct actor_id on generated events.
 */
export async function setActorContext(userId: string): Promise<void> {
  const supabase = createServiceClient();
  await supabase.rpc('set_config', {
    setting: 'app.current_user_id',
    value: userId,
  });
}

/**
 * Set an optional note that will be attached to the next agent_contact event.
 * The DB trigger reads this from the session variable and stores it in metadata.
 * Pass empty string to clear.
 */
export async function setNoteContext(note: string): Promise<void> {
  const supabase = createServiceClient();
  await supabase.rpc('set_config', {
    setting: 'app.current_note',
    value: note,
  });
}

/**
 * Get events for a specific contact, newest first.
 */
export async function getEventsForContact(
  filters: EventFilterInput
): Promise<{ events: ContactEvent[]; total: number }> {
  const supabase = createServiceClient();
  const { contact_id, event_type, limit = 50, offset = 0 } = filters;

  let query = supabase
    .from(TABLE)
    .select('*', { count: 'exact' })
    .eq('contact_id', contact_id);

  if (event_type) {
    query = query.eq('event_type', event_type);
  }

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error(`Failed to list events: ${error.message}`);

  return {
    events: (data ?? []) as ContactEvent[],
    total: count ?? 0,
  };
}

/**
 * Get the most recent events across all contacts, filtered by type.
 */
export async function getRecentEventsByType(
  eventType: string,
  limit = 50
): Promise<ContactEvent[]> {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('event_type', eventType)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Failed to list events by type: ${error.message}`);
  return (data ?? []) as ContactEvent[];
}
