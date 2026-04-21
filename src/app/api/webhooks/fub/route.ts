import { NextRequest, NextResponse } from 'next/server';
import {
  verifyWebhookSignature,
  processWebhookEvent,
  type FubWebhookPayload,
} from '@/lib/integrations/fub-webhook';

export async function POST(request: NextRequest) {
  const signature = request.headers.get('x-fub-signature') ?? '';
  const rawBody = await request.text();

  // Verify signature if webhook secret is configured
  const webhookSecret = process.env.FUB_WEBHOOK_SECRET;
  if (webhookSecret) {
    if (!signature) {
      return NextResponse.json(
        { error: 'Missing webhook signature' },
        { status: 401 }
      );
    }

    try {
      const valid = verifyWebhookSignature(rawBody, signature, webhookSecret);
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid webhook signature' },
          { status: 401 }
        );
      }
    } catch {
      return NextResponse.json(
        { error: 'Signature verification failed' },
        { status: 401 }
      );
    }
  }

  let payload: FubWebhookPayload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload' },
      { status: 400 }
    );
  }

  if (!payload.event) {
    return NextResponse.json(
      { error: 'Missing event type' },
      { status: 400 }
    );
  }

  try {
    const result = await processWebhookEvent(payload);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Webhook processing failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
