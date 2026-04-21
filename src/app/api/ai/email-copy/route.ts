import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { z } from 'zod';
import { generateEmailCopy } from '@/lib/ai/email-copy';

const emailSchema = z.object({
  segmentDescription: z.string().min(1),
  contactCount: z.number().int().min(1),
  avgScore: z.number().int(),
  temperature: z.string(),
  communities: z.array(z.string()),
  avgPropertyValue: z.number().nullable(),
  tone: z.enum(['professional', 'friendly', 'urgent']),
});

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const validation = emailSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const result = await generateEmailCopy(validation.data, user.id);
  return NextResponse.json(result);
}
