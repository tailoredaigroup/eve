import { createServiceClient } from '@/lib/db/supabase-client';
import type {
  Contact,
  ContactInsert,
  ContactUpdate,
  ContactWithAgent,
} from '@/types';
import type { ContactFilterInput } from '@/lib/validators/contacts';

const TABLE = 'contacts';

export interface ContactListResult {
  contacts: ContactWithAgent[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

export async function listContacts(filters: ContactFilterInput): Promise<ContactListResult> {
  const supabase = createServiceClient();
  const { page, per_page, sort_by, sort_order, ...where } = filters;

  let query = supabase
    .from(TABLE)
    .select('*, agent:agents!assigned_agent_id(id, first_name, last_name, email)', { count: 'exact' })
    .or('is_deleted.eq.false,is_deleted.is.null');

  // Apply filters
  if (where.search) {
    query = query.or(
      `first_name.ilike.%${where.search}%,last_name.ilike.%${where.search}%,email.ilike.%${where.search}%,phone.ilike.%${where.search}%,community.ilike.%${where.search}%`
    );
  }
  if (where.lead_temperature) {
    query = query.eq('lead_temperature', where.lead_temperature);
  }
  if (where.lead_stage) {
    query = query.eq('lead_stage', where.lead_stage);
  }
  if (where.original_source) {
    query = query.eq('original_source', where.original_source);
  }
  if (where.assigned_agent_id) {
    if (where.assigned_agent_id === 'unassigned') {
      query = query.is('assigned_agent_id', null);
    } else {
      query = query.eq('assigned_agent_id', where.assigned_agent_id);
    }
  }
  if (where.community) {
    query = query.ilike('community', `%${where.community}%`);
  }
  if (where.tags && where.tags.length > 0) {
    query = query.overlaps('tags', where.tags);
  }
  if (where.min_score !== undefined) {
    query = query.gte('ncc_composite_score', where.min_score);
  }
  if (where.max_score !== undefined) {
    query = query.lte('ncc_composite_score', where.max_score);
  }

  // Pagination
  const from = (page - 1) * per_page;
  const to = from + per_page - 1;

  query = query
    .order(sort_by, { ascending: sort_order === 'asc' })
    .range(from, to);

  const { data, error, count } = await query;

  if (error) throw new Error(`Failed to list contacts: ${error.message}`);

  const total = count ?? 0;

  return {
    contacts: (data ?? []) as ContactWithAgent[],
    total,
    page,
    per_page,
    total_pages: Math.ceil(total / per_page),
  };
}

export async function getContactById(id: string): Promise<ContactWithAgent | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select('*, agent:agents!assigned_agent_id(id, first_name, last_name, email)')
    .eq('id', id)
    .or('is_deleted.eq.false,is_deleted.is.null')
    .single();

  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to fetch contact: ${error.message}`);
  }
  return (data as ContactWithAgent) ?? null;
}

export async function createContact(input: ContactInsert): Promise<Contact> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .insert(input)
    .select()
    .single();

  if (error) throw new Error(`Failed to create contact: ${error.message}`);
  return data as Contact;
}

export async function updateContact(id: string, input: ContactUpdate): Promise<Contact> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(`Failed to update contact: ${error.message}`);
  return data as Contact;
}

export async function deleteContact(id: string): Promise<void> {
  const supabase = createServiceClient();
  const { error } = await supabase
    .from(TABLE)
    .delete()
    .eq('id', id);

  if (error) throw new Error(`Failed to delete contact: ${error.message}`);
}

export async function bulkUpdateContacts(
  ids: string[],
  update: ContactUpdate
): Promise<number> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .update(update)
    .in('id', ids)
    .select('id');

  if (error) throw new Error(`Failed to bulk update contacts: ${error.message}`);
  return data?.length ?? 0;
}

/**
 * Find potential duplicate contacts by email, phone, or fuzzy name+address match.
 */
export async function findDuplicates(
  email: string | null,
  phone: string | null,
  firstName: string,
  lastName: string,
  streetAddress: string | null
): Promise<Contact[]> {
  const supabase = createServiceClient();
  const conditions: string[] = [];

  if (email) {
    conditions.push(`email.eq.${email}`);
  }
  if (phone) {
    conditions.push(`phone.eq.${phone}`);
  }

  // If no email or phone, return empty (fuzzy matching via RPC)
  if (conditions.length === 0 && !streetAddress) {
    return [];
  }

  // Try exact match first
  if (conditions.length > 0) {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .or(conditions.join(','))
      .or('is_deleted.eq.false,is_deleted.is.null');

    if (error) throw new Error(`Failed to find duplicates: ${error.message}`);
    if (data && data.length > 0) return data as Contact[];
  }

  // Fuzzy match on name + address via pg_trgm
  if (streetAddress) {
    const fullName = `${firstName} ${lastName}`;
    const { data, error } = await supabase
      .rpc('find_fuzzy_duplicates', {
        p_name: fullName,
        p_address: streetAddress,
        p_threshold: 0.7,
      });

    if (error) {
      // RPC might not exist yet, gracefully degrade
      return [];
    }
    return (data ?? []) as Contact[];
  }

  return [];
}

export async function getContactStats(): Promise<{
  total: number;
  by_temperature: Record<string, number>;
  by_source: Record<string, number>;
  by_stage: Record<string, number>;
}> {
  const supabase = createServiceClient();

  const [totalResult, tempResult, sourceResult, stageResult] = await Promise.all([
    supabase.from(TABLE).select('id', { count: 'exact', head: true }).or('is_deleted.eq.false,is_deleted.is.null'),
    supabase.rpc('contact_count_by_field', { field_name: 'lead_temperature' }),
    supabase.rpc('contact_count_by_field', { field_name: 'original_source' }),
    supabase.rpc('contact_count_by_field', { field_name: 'lead_stage' }),
  ]);

  const toRecord = (data: Array<{ value: string; count: number }> | null) => {
    const record: Record<string, number> = {};
    for (const row of data ?? []) {
      record[row.value] = row.count;
    }
    return record;
  };

  return {
    total: totalResult.count ?? 0,
    by_temperature: toRecord(tempResult.data),
    by_source: toRecord(sourceResult.data),
    by_stage: toRecord(stageResult.data),
  };
}
