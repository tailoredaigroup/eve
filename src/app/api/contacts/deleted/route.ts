import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';

/**
 * GET /api/contacts/deleted
 * Admin only: list soft-deleted contacts for the Deleted Contacts view.
 */
export async function GET() {
  const result = await requireAdmin();
  if ('error' in result) return result.error;

  const service = createServiceClient();
  const { data, error } = await service
    .from('contacts')
    .select('id, first_name, last_name, email, phone, deleted_at, deleted_by')
    .eq('is_deleted', true)
    .order('deleted_at', { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ contacts: data ?? [] });
}
