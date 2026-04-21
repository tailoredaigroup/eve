import { NextRequest, NextResponse } from 'next/server';
import { intelligenceService } from '@/lib/services';

export async function POST(_request: NextRequest) {
  // This endpoint is called by Cloudflare Cron Triggers.
  // No auth check — cron triggers call directly.
  // In production, protect with a shared secret header.
  try {
    const result = await intelligenceService.runIntelligenceJob();

    if (result.alreadyRan) {
      return NextResponse.json({
        status: 'already_ran',
        message: `Intelligence computation already completed today. ${result.processed} records processed.`,
        records_processed: result.processed,
      });
    }

    return NextResponse.json({
      status: 'completed',
      message: `Intelligence computation completed. ${result.processed} contacts processed.`,
      records_processed: result.processed,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Intelligence computation failed';
    return NextResponse.json({ error: message, status: 'failed' }, { status: 500 });
  }
}
