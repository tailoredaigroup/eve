/**
 * Smart Routing Suggestions
 *
 * AI analyzes contact distribution and routing effectiveness
 * to surface actionable suggestions.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import { callAi, isAiError } from './openrouter-client';

export interface RoutingSuggestion {
  id: string;
  priority: 'high' | 'medium' | 'low';
  title: string;
  description: string;
  actionLabel: string;
  actionHref: string;
  aiGenerated: true;
}

export interface SmartRoutingResult {
  suggestions: RoutingSuggestion[];
  aiGenerated: true;
}

export interface SmartRoutingError {
  error: string;
  aiGenerated: false;
}

const ROUTING_SYSTEM = `You are a real estate marketing strategist for New Coast Collective in the SC Lowcountry.

Analyze the contact database stats and generate 3-5 actionable suggestions. Each suggestion should:
1. Identify a specific opportunity or problem
2. Provide a concrete action
3. Include relevant numbers

Format as JSON array:
[
  {
    "priority": "high" | "medium" | "low",
    "title": "Short headline",
    "description": "2-3 sentence explanation with specific numbers",
    "actionLabel": "Button text",
    "actionHref": "/dashboard/contacts or /dashboard/routing or /dashboard/import"
  }
]

Focus on: uncontacted hot leads, underutilized channels, data gaps, re-engagement opportunities, high-value segments.`;

export async function generateRoutingSuggestions(
  userId: string
): Promise<SmartRoutingResult | SmartRoutingError> {
  const supabase = createServiceClient();

  // Gather current state
  const [
    { count: total },
    { count: hotCount },
    { count: warmUncontacted },
    { count: missingEmail },
    { count: missingPhone },
    { count: unassigned },
    { data: recentActions },
    { data: topCommunities },
  ] = await Promise.all([
    supabase.from('contacts').select('id', { count: 'exact', head: true }),
    supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('lead_temperature', 'hot'),
    supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('lead_temperature', 'warm').is('last_agent_contact', null),
    supabase.from('contacts').select('id', { count: 'exact', head: true }).is('email', null),
    supabase.from('contacts').select('id', { count: 'exact', head: true }).is('phone', null),
    supabase.from('contacts').select('id', { count: 'exact', head: true }).is('assigned_agent_id', null),
    supabase.from('marketing_actions').select('channel').eq('action_type', 'exported').limit(100),
    supabase.from('contacts').select('community').not('community', 'is', null).limit(200),
  ]);

  // Channel export counts
  const channelExports: Record<string, number> = {};
  for (const row of (recentActions ?? []) as Array<{ channel: string }>) {
    channelExports[row.channel] = (channelExports[row.channel] ?? 0) + 1;
  }

  // Community frequency
  const communityCount: Record<string, number> = {};
  for (const row of (topCommunities ?? []) as Array<{ community: string }>) {
    communityCount[row.community] = (communityCount[row.community] ?? 0) + 1;
  }
  const topComms = Object.entries(communityCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => `${name} (${count})`);

  const statsPrompt = [
    `Database stats:`,
    `- Total contacts: ${total ?? 0}`,
    `- Hot leads: ${hotCount ?? 0}`,
    `- Warm leads not yet contacted: ${warmUncontacted ?? 0}`,
    `- Contacts missing email: ${missingEmail ?? 0}`,
    `- Contacts missing phone: ${missingPhone ?? 0}`,
    `- Unassigned contacts: ${unassigned ?? 0}`,
    `- Channel exports: ${JSON.stringify(channelExports)}`,
    `- Top communities: ${topComms.join(', ') || 'none'}`,
  ].join('\n');

  const result = await callAi(
    [
      { role: 'system', content: ROUTING_SYSTEM },
      { role: 'user', content: statsPrompt },
    ],
    userId,
    'smart_routing',
    { temperature: 0.4, maxTokens: 1500 }
  );

  if (isAiError(result)) {
    return { error: result.message, aiGenerated: false };
  }

  try {
    // Extract JSON array from response
    const jsonMatch = result.content.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      return { suggestions: [], aiGenerated: true };
    }

    const parsed = JSON.parse(jsonMatch[0]) as Array<{
      priority: string;
      title: string;
      description: string;
      actionLabel: string;
      actionHref: string;
    }>;

    const suggestions: RoutingSuggestion[] = parsed.map((s, i) => ({
      id: `suggestion-${i}`,
      priority: (['high', 'medium', 'low'].includes(s.priority) ? s.priority : 'medium') as RoutingSuggestion['priority'],
      title: s.title,
      description: s.description,
      actionLabel: s.actionLabel,
      actionHref: s.actionHref || '/dashboard/contacts',
      aiGenerated: true,
    }));

    return { suggestions, aiGenerated: true };
  } catch {
    return { suggestions: [], aiGenerated: true };
  }
}
