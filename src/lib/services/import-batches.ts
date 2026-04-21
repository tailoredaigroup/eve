import { createServiceClient } from '@/lib/db/supabase-client';
import type { ImportBatch } from '@/types';

const TABLE = 'import_batches';

export async function listImportBatches(
  page: number = 1,
  perPage: number = 20
): Promise<{ batches: ImportBatch[]; total: number }> {
  const supabase = createServiceClient();
  const from = (page - 1) * perPage;
  const to = from + perPage - 1;

  const { data, error, count } = await supabase
    .from(TABLE)
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) throw new Error(`Failed to list import batches: ${error.message}`);

  return {
    batches: (data ?? []) as ImportBatch[],
    total: count ?? 0,
  };
}

export async function getImportBatch(id: string): Promise<ImportBatch | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('id', id)
    .single();

  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to fetch import batch: ${error.message}`);
  }
  return (data as ImportBatch) ?? null;
}
