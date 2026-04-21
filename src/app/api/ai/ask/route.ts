import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { z } from 'zod';
import { askNcc } from '@/lib/ai/ask-ncc';
import { getEmitter } from '@/lib/hooks';
import { isFeatureEnabled } from '@/lib/feature-flags';

const askSchema = z.object({
  question: z.string().min(1).max(1000),
  history: z.array(z.object({
    role: z.enum(['system', 'user', 'assistant']),
    content: z.string(),
  })).optional(),
});

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const validation = askSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const { question, history } = validation.data;
  const result = await askNcc(question, user.id, history);

  // Emit nat:conversation event (non-blocking)
  if (isFeatureEnabled('event_hooks')) {
    getEmitter().emit('nat:conversation', {
      question,
      userId: user.id,
      aiGenerated: 'aiGenerated' in result ? result.aiGenerated : false,
      toolsUsed: 'toolsUsed' in result ? result.toolsUsed : [],
    }, user.id).catch(() => {});
  }

  return NextResponse.json(result);
}
