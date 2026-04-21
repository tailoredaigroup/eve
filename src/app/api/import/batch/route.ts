import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { z } from 'zod';
import { processImportBatch, completeImportBatch } from '@/lib/importers';
import { contactSourceSchema } from '@/lib/validators/contacts';
import type { ParsedContactRow } from '@/lib/importers';

const batchRequestSchema = z.object({
  batchId: z.string().uuid(),
  source: contactSourceSchema,
  rowOffset: z.number().int().min(0),
  rows: z.array(
    z.object({
      data: z.any().nullable(),
      rawRow: z.record(z.string(), z.string()),
      error: z.string().optional(),
    })
  ),
  isFinal: z.boolean().optional(),
  totals: z
    .object({
      total: z.number(),
      created: z.number(),
      matched: z.number(),
      failed: z.number(),
      duplicates: z.number(),
    })
    .optional(),
});

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const validation = batchRequestSchema.safeParse(body);

  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid request', details: validation.error.issues },
      { status: 400 }
    );
  }

  const { batchId, source, rowOffset, rows, isFinal, totals } = validation.data;

  try {
    const batchRows = rows.map((r) => ({
      data: r.data as ParsedContactRow | null,
      rawRow: r.rawRow,
      error: r.error,
    }));

    const result = await processImportBatch(batchId, source, batchRows, rowOffset);

    // If this is the final batch, mark the import as complete
    if (isFinal && totals) {
      await completeImportBatch(batchId, {
        total: totals.total,
        created: totals.created + result.created,
        matched: totals.matched + result.matched,
        failed: totals.failed + result.failed,
        duplicates: totals.duplicates + result.duplicates,
      });
    }

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Batch processing failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
