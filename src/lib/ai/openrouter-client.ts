/**
 * OpenRouter Client
 *
 * Calls OpenRouter API with Claude Sonnet 4.
 * Tracks usage, enforces rate limits, handles errors gracefully.
 */

import { createServiceClient } from '@/lib/db/supabase-client';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const MODEL = 'anthropic/claude-sonnet-4.6';
const DAILY_LIMIT = 50;

// Cost estimates per 1K tokens (approximate)
const COST_PER_1K_INPUT = 0.003;
const COST_PER_1K_OUTPUT = 0.015;

export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiResponse {
  content: string;
  tokensIn: number;
  tokensOut: number;
  cost: number;
  model: string;
}

export interface AiError {
  available: false;
  message: string;
}

export type AiResult = AiResponse | AiError;

function isAiError(result: AiResult): result is AiError {
  return 'available' in result && result.available === false;
}

export { isAiError };

function getApiKey(): string {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('Missing OPENROUTER_API_KEY');
  return key;
}

/**
 * Check if user has exceeded daily rate limit.
 */
export async function checkRateLimit(userId: string): Promise<boolean> {
  const supabase = createServiceClient();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const { count } = await supabase
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', todayStart.toISOString());

  return (count ?? 0) < DAILY_LIMIT;
}

/**
 * Log AI usage to the database.
 */
export async function logUsage(
  userId: string,
  feature: string,
  response: AiResponse | null,
  durationMs: number,
  error?: string
): Promise<void> {
  const supabase = createServiceClient();
  await supabase.from('ai_usage').insert({
    user_id: userId,
    feature,
    model: response?.model ?? MODEL,
    tokens_in: response?.tokensIn ?? 0,
    tokens_out: response?.tokensOut ?? 0,
    estimated_cost: response?.cost ?? 0,
    duration_ms: durationMs,
    success: !error,
    error_message: error ?? null,
  });
}

/**
 * Call OpenRouter with messages.
 */
export async function callAi(
  messages: AiMessage[],
  userId: string,
  feature: string,
  options: { temperature?: number; maxTokens?: number } = {}
): Promise<AiResult> {
  const start = Date.now();

  // Check rate limit
  try {
    const allowed = await checkRateLimit(userId);
    if (!allowed) {
      return {
        available: false,
        message: 'Daily AI usage limit reached (50 calls/day). Try again tomorrow.',
      };
    }
  } catch {
    // If we can't check rate limit (DB issue), allow the call
  }

  let apiKey: string;
  try {
    apiKey = getApiKey();
  } catch {
    return {
      available: false,
      message: 'AI features not configured. Set OPENROUTER_API_KEY in environment.',
    };
  }

  try {
    const response = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://ncc-clearinghouse.app',
        'X-Title': 'NCC Clearinghouse',
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        temperature: options.temperature ?? 0.3,
        max_tokens: options.maxTokens ?? 2000,
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const durationMs = Date.now() - start;
      const errMsg = `OpenRouter API error ${response.status}: ${body}`;
      await logUsage(userId, feature, null, durationMs, errMsg).catch(() => {});
      return { available: false, message: 'AI features temporarily unavailable. Please try again.' };
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content ?? '';
    const usage = data.usage ?? {};
    const tokensIn = usage.prompt_tokens ?? 0;
    const tokensOut = usage.completion_tokens ?? 0;
    const cost = (tokensIn / 1000) * COST_PER_1K_INPUT + (tokensOut / 1000) * COST_PER_1K_OUTPUT;

    const aiResponse: AiResponse = {
      content,
      tokensIn,
      tokensOut,
      cost,
      model: data.model ?? MODEL,
    };

    const durationMs = Date.now() - start;
    await logUsage(userId, feature, aiResponse, durationMs).catch(() => {});

    return aiResponse;
  } catch (err) {
    const durationMs = Date.now() - start;
    const errMsg = err instanceof Error ? err.message : 'Network error';
    await logUsage(userId, feature, null, durationMs, errMsg).catch(() => {});
    return { available: false, message: 'AI features temporarily unavailable. Please try again.' };
  }
}
