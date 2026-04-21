/**
 * AI Email Copy Generator
 *
 * Generates personalized email copy for contact segments.
 */

import { callAi, isAiError } from './openrouter-client';

export type EmailTone = 'professional' | 'friendly' | 'urgent';

export interface EmailCopyInput {
  segmentDescription: string;
  contactCount: number;
  avgScore: number;
  temperature: string;
  communities: string[];
  avgPropertyValue: number | null;
  tone: EmailTone;
}

export interface EmailCopy {
  subjectLine: string;
  previewText: string;
  bodyHtml: string;
  bodyText: string;
  tone: EmailTone;
  aiGenerated: true;
}

export interface EmailCopyError {
  error: string;
  aiGenerated: false;
}

const EMAIL_SYSTEM = `You are an email copywriter for New Coast Collective, a real estate brokerage in the SC Lowcountry (Beaufort, Bluffton, Hilton Head, Sea Islands).

Generate a real estate marketing email with:
1. **Subject Line** (under 60 characters, compelling)
2. **Preview Text** (under 100 characters)
3. **Body HTML** (short, 2-3 paragraphs max, include {{first_name}} and {{community}} merge fields)
4. **Body Text** (plain text version)

CRITICAL COMPLIANCE REQUIREMENT — CAN-SPAM:
Every email MUST include an unsubscribe link and physical mailing address footer. Place these INSIDE the HTML body, not at the very end. Use this exact footer block at the bottom of the HTML section:

<p style="font-size:12px;color:#999;margin-top:24px;">
New Coast Collective | 4 Clarks Summit Dr, Bluffton, SC 29910<br>
<a href="{{unsubscribe_url}}">Unsubscribe</a> | <a href="{{preferences_url}}">Manage Preferences</a>
</p>

Also include this line at the bottom of the TEXT section:
Unsubscribe: {{unsubscribe_url}} | New Coast Collective, 4 Clarks Summit Dr, Bluffton, SC 29910

Format your response as:
SUBJECT: ...
PREVIEW: ...
HTML:
...
TEXT:
...

Keep the HTML body concise (under 300 words) so the full email fits within token limits. The email should be relevant to the Lowcountry market — marshes, coastal living, island communities, Southern charm.`;

export async function generateEmailCopy(
  input: EmailCopyInput,
  userId: string
): Promise<EmailCopy | EmailCopyError> {
  const toneInstruction = {
    professional: 'Tone: Professional and authoritative. Market expertise, data-driven.',
    friendly: 'Tone: Warm, neighborly, personal. Like a friend who happens to be in real estate.',
    urgent: 'Tone: Urgent and action-oriented. Create FOMO without being pushy. Time-sensitive opportunity.',
  };

  const prompt = [
    `Segment: ${input.segmentDescription}`,
    `Contact count: ${input.contactCount}`,
    `Average NCC Score: ${input.avgScore}`,
    `Temperature: ${input.temperature}`,
    input.communities.length > 0 ? `Communities: ${input.communities.join(', ')}` : '',
    input.avgPropertyValue ? `Average property value: $${input.avgPropertyValue.toLocaleString()}` : '',
    toneInstruction[input.tone],
  ].filter(Boolean).join('\n');

  const result = await callAi(
    [
      { role: 'system', content: EMAIL_SYSTEM },
      { role: 'user', content: prompt },
    ],
    userId,
    'email_copy',
    { temperature: 0.6, maxTokens: 2500 }
  );

  if (isAiError(result)) {
    return { error: result.message, aiGenerated: false };
  }

  return parseEmailCopy(result.content, input.tone);
}

function parseEmailCopy(content: string, tone: EmailTone): EmailCopy {
  const subjectMatch = content.match(/SUBJECT:\s*(.+)/i);
  const previewMatch = content.match(/PREVIEW:\s*(.+)/i);
  const htmlMatch = content.match(/HTML:\s*\n([\s\S]*?)(?=TEXT:|$)/i);
  const textMatch = content.match(/TEXT:\s*\n([\s\S]*)/i);

  return {
    subjectLine: subjectMatch?.[1]?.trim() ?? 'Your Lowcountry Real Estate Update',
    previewText: previewMatch?.[1]?.trim() ?? 'See what\'s happening in your market',
    bodyHtml: htmlMatch?.[1]?.trim() ?? content,
    bodyText: textMatch?.[1]?.trim() ?? content.replace(/<[^>]*>/g, ''),
    tone,
    aiGenerated: true,
  };
}
