/**
 * Session Search — Full-Text Search on Nat Conversations
 *
 * Searches stored Nat messages using PostgreSQL tsvector with ILIKE fallback.
 */

import { createServiceClient } from '@/lib/db/supabase-client';

export interface SearchResult {
  messageId: string;
  content: string;
  contactName: string | null;
  timestamp: string;
  rank: number;
}

/**
 * Search Nat conversation history via Supabase RPC (tsvector + ILIKE fallback).
 */
export async function searchSessions(
  query: string,
  agentId: string,
  limit = 20
): Promise<SearchResult[]> {
  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc('search_nat_sessions', {
    query,
    p_user_id: agentId,
    limit_count: limit,
  });

  if (error) {
    console.error('[SessionSearch] RPC error:', error.message);
    return [];
  }

  return ((data ?? []) as Array<{
    message_id: string;
    content: string;
    contact_name: string | null;
    created_at: string;
    rank: number;
  }>).map((row) => ({
    messageId: row.message_id,
    content: row.content,
    contactName: row.contact_name,
    timestamp: row.created_at,
    rank: row.rank,
  }));
}

/**
 * Save a Nat conversation message for future search.
 */
export async function saveNatMessage(
  userId: string,
  role: 'user' | 'assistant',
  content: string,
  contactName?: string,
  metadata?: Record<string, unknown>
): Promise<void> {
  const supabase = createServiceClient();

  const { error } = await supabase.from('nat_messages').insert({
    user_id: userId,
    role,
    content,
    contact_name: contactName ?? null,
    metadata: metadata ?? {},
  });

  if (error) {
    console.error('[SessionSearch] Failed to save message:', error.message);
  }
}

/**
 * Recall phrase patterns. If user message matches any, auto-trigger search.
 */
const RECALL_PATTERNS = [
  /\bdid we\b/i,
  /\blast time\b/i,
  /\bpreviously\b/i,
  /\bremember when\b/i,
  /\bhave we discussed\b/i,
  /\bwhat did we say about\b/i,
  /\bwhat did we talk about\b/i,
  /\bdo you remember\b/i,
  /\bhave we talked about\b/i,
  /\bbefore about\b/i,
];

/**
 * Detect recall phrases in a user message.
 * Returns the extracted search query if a recall phrase is detected, or null.
 */
export function detectRecallPhrase(message: string): string | null {
  for (const pattern of RECALL_PATTERNS) {
    if (pattern.test(message)) {
      // Extract the likely search topic from the message
      // Remove the recall phrase and common filler words
      const cleaned = message
        .replace(/\b(did we|last time|previously|remember when|have we discussed|what did we say about|what did we talk about|do you remember|have we talked about|before about)\b/gi, '')
        .replace(/[?.,!]/g, '')
        .trim();
      return cleaned.length > 2 ? cleaned : null;
    }
  }
  return null;
}

/**
 * Summarize search results into a context string for Nat's system prompt.
 */
export function formatSearchContext(results: SearchResult[], originalQuery: string): string {
  if (results.length === 0) return '';

  const lines = [`Previous conversations about "${originalQuery}":`];
  for (const r of results.slice(0, 5)) {
    const date = new Date(r.timestamp).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
    const snippet = r.content.length > 200 ? r.content.slice(0, 200) + '...' : r.content;
    const contact = r.contactName ? ` (re: ${r.contactName})` : '';
    lines.push(`- ${date}${contact}: ${snippet}`);
  }
  return lines.join('\n');
}
