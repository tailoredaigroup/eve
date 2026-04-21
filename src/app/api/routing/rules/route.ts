import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { z } from 'zod';
import * as routingRulesService from '@/lib/services/routing-rules';
import { marketingChannelSchema } from '@/lib/validators/contacts';

const createRuleSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(500).nullable().optional(),
  priority: z.number().int().min(0).max(1000).default(50),
  is_active: z.boolean().default(true),
  conditions: z.record(z.string(), z.unknown()),
  channel: marketingChannelSchema,
  action_template: z.string().nullable().optional(),
  delay_hours: z.number().int().min(0).max(720).default(0),
});

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const rules = await routingRulesService.listRoutingRules();
    return NextResponse.json(rules);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list rules' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const validation = createRuleSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid rule data', details: validation.error.issues },
      { status: 400 }
    );
  }

  try {
    const rule = await routingRulesService.createRoutingRule(
      validation.data as Parameters<typeof routingRulesService.createRoutingRule>[0]
    );
    return NextResponse.json(rule, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create rule' },
      { status: 500 }
    );
  }
}
