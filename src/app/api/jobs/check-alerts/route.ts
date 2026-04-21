import { NextRequest, NextResponse } from 'next/server';
import { alertService } from '@/lib/services';

export async function POST(_request: NextRequest) {
  try {
    const result = await alertService.runAlertCheckJob();

    if (result.alreadyRan) {
      return NextResponse.json({
        status: 'already_ran',
        message: 'Alert check already completed today.',
      });
    }

    return NextResponse.json({
      status: 'completed',
      created: result.created,
      delivered: result.delivered,
      duplicates: result.duplicates,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Alert check failed';
    return NextResponse.json({ error: message, status: 'failed' }, { status: 500 });
  }
}
