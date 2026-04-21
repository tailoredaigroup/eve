import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';

export async function POST(request: Request) {
  const adminCheck = await requireAdmin();
  if ('error' in adminCheck) {
    return adminCheck.error;
  }

  try {
    const body = await request.json();
    const { api_key, webhook_secret } = body;

    if (!api_key || !webhook_secret) {
      return NextResponse.json(
        { error: 'API key and webhook secret are required' },
        { status: 400 }
      );
    }

    const serviceClient = createServiceClient();

    // Upsert FUB integration config
    const { error } = await serviceClient.from('integration_configs').upsert(
      {
        integration_name: 'fub',
        api_key: api_key,
        webhook_secret: webhook_secret,
        is_enabled: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'integration_name' }
    );

    if (error) {
      return NextResponse.json(
        { error: 'Failed to save FUB configuration' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'FUB configuration saved successfully',
    });
  } catch (error) {
    console.error('FUB config error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
