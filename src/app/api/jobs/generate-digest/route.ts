import { NextRequest, NextResponse } from 'next/server';
import { digestService } from '@/lib/services';

export async function POST(_request: NextRequest) {
  try {
    const result = await digestService.runDigestJob();

    if (result.alreadyRan) {
      return NextResponse.json({
        status: 'already_ran',
        message: `Digest for week of ${result.weekStart} already generated.`,
      });
    }

    return NextResponse.json({
      status: 'completed',
      sent: result.sent,
      week_start: result.weekStart,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Digest generation failed';
    return NextResponse.json({ error: message, status: 'failed' }, { status: 500 });
  }
}
