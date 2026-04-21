import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';

export async function POST() {
  const adminCheck = await requireAdmin();
  if ('error' in adminCheck) {
    return adminCheck.error;
  }

  const serviceClient = createServiceClient();

  try {
    // Permanently delete all soft-deleted contacts
    const { data, error } = await serviceClient
      .from('contacts')
      .delete()
      .eq('is_deleted', true)
      .select('id');

    if (error) {
      return NextResponse.json(
        { error: 'Failed to purge deleted contacts' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      count: data?.length ?? 0,
    });
  } catch (error) {
    console.error('Purge deleted contacts error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
