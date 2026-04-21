import { NextResponse, type NextRequest } from 'next/server';
import { requireAuth } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { invalidatePersonalityCache } from '@/lib/personality/loader';
import { z } from 'zod';

const updateSchema = z.object({
  voice_description: z.string().max(500).nullable().optional(),
  communication_style: z.string().max(300).nullable().optional(),
  forbidden_patterns: z.array(z.string()).optional(),
  required_patterns: z.array(z.string()).optional(),
});

export async function GET() {
  if (!isFeatureEnabled('personality_layer')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAuth();
  if ('error' in result) return result.error;

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('agent_personality')
    .select('*')
    .eq('agent_id', result.auth.agent.id)
    .single();

  if (error && error.code === 'PGRST116') {
    return NextResponse.json({
      agent_id: result.auth.agent.id,
      voice_description: 'Experienced realtor. Short and direct. Approachable but honest.',
      communication_style: 'Short sentences. No filler. Lead with data. Plain text only.',
      forbidden_patterns: ['em dashes', 'asterisks', 'markdown', 'exclamation marks'],
      required_patterns: ['greet by first name on first message', 'end with next action when relevant'],
    });
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}

export async function PUT(request: NextRequest) {
  if (!isFeatureEnabled('personality_layer')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAuth();
  if ('error' in result) return result.error;

  const body = await request.json();
  const validation = updateSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json({ error: validation.error.issues }, { status: 400 });
  }

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('agent_personality')
    .upsert(
      { agent_id: result.auth.agent.id, ...validation.data },
      { onConflict: 'agent_id' }
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Invalidate cache for this agent
  invalidatePersonalityCache(result.auth.agent.id);

  return NextResponse.json(data);
}
