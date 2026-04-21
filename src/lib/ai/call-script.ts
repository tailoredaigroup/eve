/**
 * AI Call Script Generator
 *
 * Generates personalized call scripts based on contact data.
 */

import { callAi, isAiError, type AiResult } from './openrouter-client';
import type { Contact } from '@/types';

export interface CallScript {
  opening: string;
  discovery: string;
  valueProposition: string;
  close: string;
  fullScript: string;
  aiGenerated: true;
}

export interface CallScriptError {
  error: string;
  aiGenerated: false;
}

export async function generateCallScript(
  contact: Contact,
  agentName: string,
  userId: string
): Promise<CallScript | CallScriptError> {
  const prompt = buildCallScriptPrompt(contact, agentName);

  const result = await callAi(
    [
      { role: 'system', content: CALL_SCRIPT_SYSTEM },
      { role: 'user', content: prompt },
    ],
    userId,
    'call_script',
    { temperature: 0.5, maxTokens: 1500 }
  );

  if (isAiError(result)) {
    return { error: result.message, aiGenerated: false };
  }

  return parseCallScript(result.content);
}

const CALL_SCRIPT_SYSTEM = `You are writing a call script for a real estate agent at New Coast Collective. The agent is calling a homeowner or lead.

Voice rules:
- Write like you are coaching someone to have a 60-second phone conversation, not deliver a monologue.
- Short sentences. Plain words. No jargon.
- Never use em dashes. Use commas, periods, or restructure.
- Never use asterisks or markdown formatting of any kind. Plain text only.
- The whole script should be something someone could say naturally without sounding rehearsed.
- Start with their situation, not your pitch.
- Keep it to 4-5 short paragraphs max. If someone has to scroll, it is too long.
- Questions are more powerful than statements.
- Make the homeowner feel recognized, safe, and curious. Not sold to.
- End with a simple next step, not a close.

Format the script as four sections separated by "---":
- Opening: One sentence identifying who you are and why you are calling. Reference something specific about their property or situation.
- Question: One genuine question that shows you have looked at their situation.
- Value: One concrete thing you can offer them (home value snapshot, market update, etc.) described simply.
- Close: Ask permission for a simple next step. Give them control.

Example of the right tone:
"Hi Raymond, this is [Agent] with New Coast Collective. I was looking at some recent activity around Downtown Beaufort and noticed your property on 147 Downtown Dr. Have you been keeping an eye on what homes in your area are going for lately? I put together a quick snapshot of comparable sales in your neighborhood. Happy to send it over if you want to take a look, no strings attached. Would email or text work better for you?"

That is the entire script. Nothing more needed.`;

function buildCallScriptPrompt(contact: Contact, agentName: string): string {
  const lines = [
    `Contact: ${contact.first_name} ${contact.last_name}`,
    `Agent calling: ${agentName}`,
    `Temperature: ${contact.lead_temperature ?? 'unscored'}`,
    `NCC Score: ${contact.ncc_composite_score ?? 'unscored'}`,
  ];

  if (contact.street_address) lines.push(`Property: ${contact.street_address}, ${contact.city ?? ''} ${contact.state ?? 'SC'}`);
  if (contact.community) lines.push(`Community: ${contact.community}`);
  if (contact.property_value) lines.push(`Home Value: $${Number(contact.property_value).toLocaleString()}`);
  if (contact.equity_amount) lines.push(`Equity: $${Number(contact.equity_amount).toLocaleString()} (${contact.equity_percentage ?? '?'}%)`);
  if (contact.years_owned) lines.push(`Years Owned: ${contact.years_owned}`);
  if (contact.fello_lead_score) lines.push(`Fello Lead Score: ${contact.fello_lead_score}`);
  if (contact.fello_propensity_score) lines.push(`Propensity to Sell: ${contact.fello_propensity_score}`);
  if (contact.last_agent_contact) lines.push(`Last Contact: ${contact.last_agent_contact}`);
  const tags = contact.tags ?? [];
  if (tags.length > 0) lines.push(`Tags: ${tags.join(', ')}`);
  if (contact.original_source) lines.push(`Source: ${contact.original_source}`);

  return lines.join('\n');
}

function parseCallScript(content: string): CallScript {
  const sections = content.split('---').map((s) => s.trim()).filter(Boolean);

  // Try to extract labeled sections
  let opening = '';
  let discovery = '';
  let valueProposition = '';
  let close = '';

  for (const section of sections) {
    const lower = section.toLowerCase();
    if (lower.includes('opening') || lower.includes('hook') || sections.indexOf(section) === 0) {
      opening = opening || section.replace(/^\*?\*?opening\*?\*?:?\s*/i, '').replace(/^\*?\*?hook\*?\*?:?\s*/i, '');
    } else if (lower.includes('discovery') || lower.includes('question')) {
      discovery = section.replace(/^\*?\*?discovery\*?\*?:?\s*/i, '').replace(/^\*?\*?questions?\*?\*?:?\s*/i, '');
    } else if (lower.includes('value') || lower.includes('proposition')) {
      valueProposition = section.replace(/^\*?\*?value proposition\*?\*?:?\s*/i, '');
    } else if (lower.includes('close') || lower.includes('next step')) {
      close = section.replace(/^\*?\*?close?\*?\*?:?\s*/i, '').replace(/^\*?\*?next steps?\*?\*?:?\s*/i, '');
    }
  }

  // Fallback: split evenly if sections weren't labeled
  if (!opening && sections.length >= 4) {
    opening = sections[0];
    discovery = sections[1];
    valueProposition = sections[2];
    close = sections[3];
  } else if (!opening) {
    opening = content;
  }

  return {
    opening,
    discovery,
    valueProposition,
    close,
    fullScript: content,
    aiGenerated: true,
  };
}
