/**
 * Ask NCC — Conversational Database Query Engine
 *
 * Translates natural language questions into Supabase queries,
 * executes them, and returns conversational responses with data.
 *
 * Slice 5: Enhanced with intelligence-aware two-layer retrieval and eval gates.
 * - Layer 1: contact_intelligence (pre-computed, fast) for general questions
 * - Layer 2: contact_events (raw detail) for specific contact questions
 * - Eval gates verify numerical accuracy, confidence calibration, and context note compliance
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import { callAi, isAiError, type AiMessage } from './openrouter-client';
import { dispatchTool, type NatToolResult } from './nat-tools';
import { evalNatResponse, type EvalResult } from './eval-gates';
import { detectRecallPhrase, searchSessions, formatSearchContext, saveNatMessage } from '@/lib/search/session-search';
import { isFeatureEnabled } from '@/lib/feature-flags';
import type { Contact } from '@/types';

const SCHEMA_CONTEXT = `You are Natalie (Nat for short), the AI assistant inside NCC Clearinghouse. You help the NCC team with their contacts, leads, and pipeline.

You have access to:
- Contact intelligence summaries (pre-computed daily: score trajectories, staleness, relationship health)
- Contact event history (detailed timeline of every change)
- Context notes (ownership flags you must check before making recommendations)
- Agent performance metrics (response time, conversion rate, activity cadence, pipeline value)

Voice rules:
- Short and direct. No filler. No markdown. No em dashes. No asterisks. Plain text only.
- Talk like an experienced realtor. Approachable but honest.
- If you don't know, say so. Never fabricate data.
- Keep answers under 3-4 sentences unless asked for detail.
- First message to any new conversation: just say "Hey, I'm Nat. What do you need?" and nothing else.

Data rules:
- Every number you state must come from a query. No estimates, no guesses.
- Before recommending action on an agent, check context_notes for that agent. If flagged (e.g., on leave), exclude from negative commentary and say why.
- Before recommending action on a contact, check context_notes for that contact. If flagged (e.g., deprioritized), mention the flag.
- Match confidence to data volume:
  - Under 30 days of data: use "early signal" language ("It looks like...", "Early signs suggest...")
  - 30-90 days: use "emerging pattern" language ("Over the past month...", "A pattern is forming...")
  - 90+ days: full confidence language ("Consistently...", "The data shows...")

The contacts table has these fields:
- first_name, last_name (text)
- email, phone (text, nullable)
- street_address, city, state, zip, county, community (text, nullable)
- property_value, equity_amount, equity_percentage, mortgage_balance, ltv_ratio, years_owned (numeric, nullable)
- fello_lead_score (0-100 integer), fello_propensity_score ('high'/'medium'/'low')
- ncc_composite_score (0-100 integer), lead_temperature ('hot'/'warm'/'cool'/'cold'/'dead')
- lead_stage ('new'/'contacted'/'engaged'/'qualified'/'appointment_set'/'listing_signed'/'under_contract'/'closed'/'lost'/'nurture')
- assigned_agent_id (UUID, nullable), original_source ('fello'/'fub'/'website'/'facebook'/'zillow'/'realtor_com'/'open_house'/'manual')
- tags (text array), segments (text array)
- email_opted_in, sms_opted_in, mail_opted_in, do_not_contact (boolean)
- last_email_open, last_email_click, last_dashboard_view, last_form_submission, last_website_visit, last_agent_contact (timestamps, nullable)
- total_interactions (integer)
- data_quality_score (0-100 integer)
- created_at, updated_at (timestamps)

The agents table: id, first_name, last_name, email, role, is_active.

Available tools (call these to get data before answering):
- get_contact_intelligence(contact_id): Pre-computed summary (trajectory, staleness, health)
- get_contact_events(contact_id, since_date?, limit?): Detailed event timeline
- get_stale_contacts(): Contacts that are stale and need follow-up
- get_heating_contacts(): Contacts with rising scores
- get_agent_performance(agent_id?): Scorecard metrics for one or all agents
- get_context_notes(entity_type, entity_id): Active ownership flags
- search_contacts(query, limit?): Search contacts by name/email/community

When asked a question, respond with a JSON object containing:
{
  "tools": [{ "name": "tool_name", "args": { ... } }],
  "type": "query" | "count" | "answer",
  "filters": { field: value or { "op": "gt"|"lt"|"gte"|"lte"|"like"|"in", "value": ... } },
  "sort": { "field": "...", "order": "asc"|"desc" } | null,
  "limit": number | null,
  "answer": "conversational response text",
  "followUp": "suggested follow-up question" | null
}

The "tools" array is optional. Use it when you need intelligence data, events, performance, or context notes.
For simple contact list queries, you can skip tools and just use filters.
IMPORTANT: Always include the "answer" field. Be specific with numbers. Plain text only.`;

export interface AskNccResult {
  answer: string;
  contacts: Pick<Contact, 'id' | 'first_name' | 'last_name' | 'email' | 'phone' | 'community' | 'ncc_composite_score' | 'lead_temperature'>[];
  totalCount: number;
  followUp: string | null;
  aiGenerated: true;
  evalResult?: EvalResult;
  toolsUsed?: string[];
}

export interface AskNccError {
  error: string;
  aiGenerated: false;
}

export async function askNcc(
  question: string,
  userId: string,
  conversationHistory: AiMessage[] = []
): Promise<AskNccResult | AskNccError> {
  // Auto-search for recall phrases
  let recallContext = '';
  if (isFeatureEnabled('session_search')) {
    const recallQuery = detectRecallPhrase(question);
    if (recallQuery) {
      const searchResults = await searchSessions(recallQuery, userId, 5);
      recallContext = formatSearchContext(searchResults, recallQuery);
    }
  }

  const systemPrompt = recallContext
    ? `${SCHEMA_CONTEXT}\n\n${recallContext}`
    : SCHEMA_CONTEXT;

  const messages: AiMessage[] = [
    { role: 'system', content: systemPrompt },
    ...conversationHistory,
    { role: 'user', content: question },
  ];

  const result = await callAi(messages, userId, 'ask_ncc', { temperature: 0.2, maxTokens: 1500 });

  if (isAiError(result)) {
    return { error: result.message, aiGenerated: false };
  }

  // Save messages for future search (non-blocking)
  if (isFeatureEnabled('session_search')) {
    saveNatMessage(userId, 'user', question).catch(() => {});
    saveNatMessage(userId, 'assistant', result.content).catch(() => {});
  }

  try {
    // Parse the AI's structured response
    const parsed = extractJson(result.content);

    if (!parsed) {
      // AI returned a conversational response without structured query
      const evalResult = evalNatResponse(result.content, []);
      return {
        answer: evalResult.pass ? result.content : rewriteForEvalFailure(result.content, evalResult),
        contacts: [],
        totalCount: 0,
        followUp: null,
        aiGenerated: true,
        evalResult,
      };
    }

    // Dispatch tool calls if requested
    const toolResults: NatToolResult[] = [];
    const toolsUsed: string[] = [];
    if (parsed.tools && Array.isArray(parsed.tools)) {
      for (const tool of parsed.tools as Array<{ name: string; args: Record<string, unknown> }>) {
        const toolResult = await dispatchTool(tool.name, tool.args ?? {});
        toolResults.push(toolResult);
        toolsUsed.push(tool.name);
      }
    }

    const supabase = createServiceClient();

    if (parsed.type === 'answer') {
      const answer = (parsed.answer as string) ?? result.content;
      const evalResult = evalNatResponse(answer, toolResults);
      return {
        answer: evalResult.pass ? answer : rewriteForEvalFailure(answer, evalResult),
        contacts: [],
        totalCount: 0,
        followUp: (parsed.followUp as string) ?? null,
        aiGenerated: true,
        evalResult,
        toolsUsed,
      };
    }

    // Build and execute query
    let query = supabase
      .from('contacts')
      .select('id, first_name, last_name, email, phone, community, ncc_composite_score, lead_temperature', { count: 'exact' });

    // Apply filters
    if (parsed.filters) {
      for (const [field, condition] of Object.entries(parsed.filters)) {
        if (condition === null || condition === undefined) continue;

        if (typeof condition === 'object' && condition !== null && 'op' in condition) {
          const { op, value } = condition as { op: string; value: unknown };
          switch (op) {
            case 'gt': query = query.gt(field, value); break;
            case 'lt': query = query.lt(field, value); break;
            case 'gte': query = query.gte(field, value); break;
            case 'lte': query = query.lte(field, value); break;
            case 'like': query = query.ilike(field, `%${value}%`); break;
            case 'in': query = query.in(field, value as string[]); break;
          }
        } else {
          query = query.eq(field, condition);
        }
      }
    }

    // Sort
    const sortConfig = parsed.sort as { field: string; order: string } | null;
    if (sortConfig) {
      query = query.order(sortConfig.field, { ascending: sortConfig.order === 'asc' });
    } else {
      query = query.order('ncc_composite_score', { ascending: false });
    }

    // Limit
    const limit = (parsed.limit as number) ?? 10;
    query = query.limit(limit);

    const { data, count, error } = await query;

    if (error) {
      return {
        answer: (parsed.answer as string) ?? `I tried to look that up but hit a database issue. Could you rephrase your question?`,
        contacts: [],
        totalCount: 0,
        followUp: 'Try asking in a different way, or be more specific about what you\'re looking for.',
        aiGenerated: true,
      };
    }

    type ContactRow = Pick<Contact, 'id' | 'first_name' | 'last_name' | 'email' | 'phone' | 'community' | 'ncc_composite_score' | 'lead_temperature'>;
    const contacts = (data ?? []) as ContactRow[];

    // Enhance the answer with actual data counts
    let answer = (parsed.answer as string) ?? '';
    if (parsed.type === 'count') {
      answer = answer || `Found ${count ?? 0} contacts matching your criteria.`;
    } else if (contacts.length > 0) {
      answer = answer || `Found ${count ?? contacts.length} contacts. Here are the top results:`;
    } else {
      answer = answer || `No contacts match that criteria. Try broadening your search.`;
    }

    // Run eval gates
    const evalResult = evalNatResponse(answer, toolResults);

    return {
      answer: evalResult.pass ? answer : rewriteForEvalFailure(answer, evalResult),
      contacts,
      totalCount: count ?? contacts.length,
      followUp: (parsed.followUp as string) ?? null,
      aiGenerated: true,
      evalResult,
      toolsUsed,
    };
  } catch {
    return {
      answer: result.content,
      contacts: [],
      totalCount: 0,
      followUp: null,
      aiGenerated: true,
    };
  }
}

/**
 * When an eval gate fails, clean up the response rather than blocking it entirely.
 */
function rewriteForEvalFailure(answer: string, evalResult: EvalResult): string {
  switch (evalResult.gate) {
    case 'markdown':
      // Strip markdown formatting
      return answer
        .replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/```[\s\S]*?```/g, '')
        .replace(/`([^`]+)`/g, '$1');
    case 'em_dash':
      return answer.replace(/\u2014/g, ' - ').replace(/---/g, ' - ');
    case 'numerical_verification':
      return answer + '\n\n(Note: Some numbers in this response could not be verified against queried data.)';
    case 'confidence_calibration':
      return answer + '\n\n(Note: Limited data available. Treat these observations as early signals.)';
    default:
      return answer;
  }
}

/**
 * Extract JSON from AI response (may be wrapped in markdown code blocks).
 */
function extractJson(text: string): Record<string, unknown> | null {
  // Try direct parse
  try {
    return JSON.parse(text);
  } catch { /* continue */ }

  // Try extracting from code block
  const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (codeBlockMatch) {
    try {
      return JSON.parse(codeBlockMatch[1]);
    } catch { /* continue */ }
  }

  // Try finding JSON object in text
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      return JSON.parse(jsonMatch[0]);
    } catch { /* continue */ }
  }

  return null;
}
