import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { z } from 'zod';
import { createImportBatch } from '@/lib/importers';
import { contactSourceSchema } from '@/lib/validators/contacts';

const initRequestSchema = z.object({
  filename: z.string().min(1, 'Filename is required'),
  source: contactSourceSchema,
  totalRows: z.number().int().min(1, 'Must have at least 1 row'),
});

/**
 * POST /api/import/process
 *
 * Creates an import batch record and returns the batchId.
 * The frontend then sends rows in chunks to /api/import/batch.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const validation = initRequestSchema.safeParse(body);

  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid request', details: validation.error.issues },
      { status: 400 }
    );
  }

  const { filename, source, totalRows } = validation.data;

  try {
    const batchId = await createImportBatch(filename, source, totalRows, user.id);

    return NextResponse.json({ batchId, totalRows });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create import batch';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
