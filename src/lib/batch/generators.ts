/**
 * AI Content Generators for the Overnight Batch
 *
 * Generates context summaries, email drafts, text messages, and call scripts.
 * Uses Haiku for context cards, Sonnet for messages.
 */

import type { Contact } from '@/types';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const HAIKU = 'anthropic/claude-haiku-4-5-20251001';
const SONNET = 'anthropic/claude-sonnet-4.6';

export interface GeneratedContent {
  contextSummary: string;
  messageSubject: string | null;
  messageBody: string;
}

function getApiKey(): string {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('Missing OPENROUTER_API_KEY');
  return key;
}

async function callModel(
  model: string,
  system: string,
  prompt: string,
  options: { temperature?: number; maxTokens?: number } = {}
): Promise<string> {
  const response = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${getApiKey()}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://ncc-clearinghouse.app',
      'X-Title': 'NCC Batch Processor',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
      temperature: options.temperature ?? 0.3,
      max_tokens: options.maxTokens ?? 1000,
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenRouter ${response.status}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content ?? '';
}

function contactBrief(contact: Contact): string {
  const lines = [
    `Name: ${contact.first_name} ${contact.last_name}`,
    `Score: ${contact.ncc_composite_score ?? 'unscored'} (${contact.lead_temperature ?? 'unknown'})`,
  ];
  if (contact.community) lines.push(`Community: ${contact.community}`);
  if (contact.property_value) lines.push(`Home Value: $${Number(contact.property_value).toLocaleString()}`);
  if (contact.equity_percentage) lines.push(`Equity: ${contact.equity_percentage}%`);
  if (contact.years_owned) lines.push(`Years Owned: ${contact.years_owned}`);
  if (contact.fello_propensity_score) lines.push(`Propensity: ${contact.fello_propensity_score}`);
  if (contact.last_agent_contact) {
    const days = Math.floor((Date.now() - new Date(contact.last_agent_contact).getTime()) / 86400000);
    lines.push(`Last Contact: ${days} days ago`);
  } else {
    lines.push(`Last Contact: never`);
  }
  if (contact.tags?.length) lines.push(`Tags: ${contact.tags.join(', ')}`);
  return lines.join('\n');
}

/**
 * Generate context summary (Haiku — fast, cheap)
 */
export async function generateContext(
  contact: Contact,
  triggerReason: string
): Promise<string> {
  const system = `You write 2-3 sentence intel briefings for real estate agents. Be direct and specific. Include the contact's name, key data points, and why they're being surfaced today. No fluff.`;
  const prompt = `Trigger: ${triggerReason}\n\n${contactBrief(contact)}`;

  return callModel(HAIKU, system, prompt, { temperature: 0.2, maxTokens: 200 });
}

/**
 * Generate email draft (Sonnet — high quality)
 */
export async function generateEmail(
  contact: Contact,
  triggerReason: string,
  tone: string,
  agentName: string
): Promise<{ subject: string; body: string }> {
  const toneMap: Record<string, string> = {
    professional: 'Professional and authoritative. Market expertise, data-driven.',
    friendly: 'Warm, neighborly, personal. Like a friend in real estate.',
    urgent: 'Action-oriented, time-sensitive. Create FOMO without being pushy.',
  };

  const system = `You write short real estate emails for New Coast Collective in the SC Lowcountry.

Format EXACTLY as:
SUBJECT: (under 60 chars)
BODY:
(2-3 short paragraphs, use first name, reference their community/property. Include CAN-SPAM footer.)

Footer to include at the end:
New Coast Collective | 4 Clarks Summit Dr, Bluffton, SC 29910
Unsubscribe: {{unsubscribe_url}}

Tone: ${toneMap[tone] ?? toneMap.professional}
Agent signing: ${agentName}`;

  const prompt = `Reason for outreach: ${triggerReason}\n\n${contactBrief(contact)}`;
  const content = await callModel(SONNET, system, prompt, { temperature: 0.5, maxTokens: 800 });

  const subjectMatch = content.match(/SUBJECT:\s*(.+)/i);
  const bodyMatch = content.match(/BODY:\s*\n([\s\S]*)/i);

  return {
    subject: subjectMatch?.[1]?.trim() ?? `${contact.first_name}, a quick note about your ${contact.community ?? 'Lowcountry'} home`,
    body: bodyMatch?.[1]?.trim() ?? content,
  };
}

/**
 * Generate text message (Sonnet — under 160 chars)
 */
export async function generateText(
  contact: Contact,
  triggerReason: string,
  agentName: string
): Promise<string> {
  const system = `Write a single SMS text message (under 160 characters) from a real estate agent. Personal, conversational, no salesy language. Sign with agent's first name.`;
  const prompt = `Agent: ${agentName}\nReason: ${triggerReason}\n\n${contactBrief(contact)}`;
  const content = await callModel(SONNET, system, prompt, { temperature: 0.5, maxTokens: 100 });

  // Ensure under 160 chars
  return content.replace(/^["']|["']$/g, '').trim().slice(0, 160);
}

/**
 * Generate call script (Haiku — fast)
 */
export async function generateCallScript(
  contact: Contact,
  triggerReason: string,
  agentName: string
): Promise<string> {
  const system = `Write a brief call script for a Lowcountry real estate agent. Four sections separated by ---:
OPENING (personalized hook, 2-3 sentences)
---
DISCOVERY (3 questions to ask)
---
VALUE PROPOSITION (based on their equity/market position)
---
CLOSE (specific next step)

Keep it natural, not salesy. Agent name: ${agentName}`;

  const prompt = `Reason for call: ${triggerReason}\n\n${contactBrief(contact)}`;
  return callModel(HAIKU, system, prompt, { temperature: 0.4, maxTokens: 600 });
}

/**
 * Generate content for a triggered action.
 */
export async function generateActionContent(
  contact: Contact,
  actionType: string,
  triggerReason: string,
  tone: string,
  agentName: string
): Promise<GeneratedContent> {
  const contextSummary = await generateContext(contact, triggerReason);

  if (actionType === 'email') {
    const { subject, body } = await generateEmail(contact, triggerReason, tone, agentName);
    return { contextSummary, messageSubject: subject, messageBody: body };
  }

  if (actionType === 'text') {
    const body = await generateText(contact, triggerReason, agentName);
    return { contextSummary, messageSubject: null, messageBody: body };
  }

  if (actionType === 'call') {
    const script = await generateCallScript(contact, triggerReason, agentName);
    return { contextSummary, messageSubject: null, messageBody: script };
  }

  return { contextSummary, messageSubject: null, messageBody: contextSummary };
}
