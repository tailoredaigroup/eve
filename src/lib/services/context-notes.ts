import { createServiceClient } from '@/lib/db/supabase-client';
import type { ContextNote, ContextNoteInsert, ContextNoteUpdate } from '@/types';

const TABLE = 'context_notes';

export async function listContextNotes(
  entityType: string,
  entityId: string,
  includeInactive = false
): Promise<ContextNote[]> {
  const supabase = createServiceClient();

  let query = supabase
    .from(TABLE)
    .select('*')
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .order('created_at', { ascending: false });

  if (!includeInactive) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Failed to list context notes: ${error.message}`);
  return (data ?? []) as ContextNote[];
}

export async function getContextNote(id: string): Promise<ContextNote | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('id', id)
    .single();

  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to fetch context note: ${error.message}`);
  }
  return (data as ContextNote) ?? null;
}

export async function createContextNote(input: ContextNoteInsert): Promise<ContextNote> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .insert(input)
    .select()
    .single();

  if (error) throw new Error(`Failed to create context note: ${error.message}`);
  return data as ContextNote;
}

export async function updateContextNote(
  id: string,
  input: ContextNoteUpdate
): Promise<ContextNote> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(`Failed to update context note: ${error.message}`);
  return data as ContextNote;
}

export async function deleteContextNote(id: string): Promise<void> {
  const supabase = createServiceClient();
  const { error } = await supabase
    .from(TABLE)
    .delete()
    .eq('id', id);

  if (error) throw new Error(`Failed to delete context note: ${error.message}`);
}
