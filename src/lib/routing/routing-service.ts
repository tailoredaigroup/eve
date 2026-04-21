/**
 * Routing Service
 *
 * Orchestrates rule evaluation, logs matches to marketing_actions,
 * and provides routing stats.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import type { Contact, RoutingRule, MarketingChannel } from '@/types';
import { evaluateRules, type RoutingMatch } from './rule-evaluator';

export interface RoutingResult {
  contactId: string;
  matches: RoutingMatch[];
  actionsCreated: number;
}

export interface BatchRoutingResult {
  totalContacts: number;
  totalActions: number;
  byChannel: Record<string, number>;
  results: RoutingResult[];
}

/**
 * Fetch all active routing rules.
 */
export async function getActiveRules(): Promise<RoutingRule[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('routing_rules')
    .select('*')
    .eq('is_active', true)
    .order('priority', { ascending: false });

  if (error) throw new Error(`Failed to fetch routing rules: ${error.message}`);
  return (data ?? []) as RoutingRule[];
}

/**
 * Route a single contact: evaluate rules and log actions.
 */
export async function routeContact(
  contact: Contact,
  rules?: RoutingRule[]
): Promise<RoutingResult> {
  const supabase = createServiceClient();
  const activeRules = rules ?? (await getActiveRules());

  const matches = evaluateRules(contact, activeRules);

  // Log each match to marketing_actions
  for (const match of matches) {
    await supabase.from('marketing_actions').insert({
      contact_id: contact.id,
      channel: match.channel,
      action_type: 'queued',
      campaign_name: match.rule.name,
      content_summary: match.rule.description,
      metadata: {
        rule_id: match.rule.id,
        delay_hours: match.delayHours,
        action_template: match.rule.action_template,
      },
    });
  }

  return {
    contactId: contact.id,
    matches,
    actionsCreated: matches.length,
  };
}

/**
 * Route a batch of contacts (after import).
 */
export async function routeBatch(
  contactIds: string[]
): Promise<BatchRoutingResult> {
  const supabase = createServiceClient();
  const rules = await getActiveRules();

  const { data: contacts, error } = await supabase
    .from('contacts')
    .select('*')
    .in('id', contactIds);

  if (error || !contacts) {
    throw new Error(`Failed to fetch contacts for routing: ${error?.message}`);
  }

  const byChannel: Record<string, number> = {};
  const results: RoutingResult[] = [];
  let totalActions = 0;

  for (const contact of contacts as Contact[]) {
    const result = await routeContact(contact, rules);
    results.push(result);
    totalActions += result.actionsCreated;

    for (const match of result.matches) {
      byChannel[match.channel] = (byChannel[match.channel] ?? 0) + 1;
    }
  }

  return {
    totalContacts: contacts.length,
    totalActions,
    byChannel,
    results,
  };
}

/**
 * Get routing queue stats (contacts queued per channel).
 */
export async function getRoutingStats(): Promise<{
  byChannel: Record<string, number>;
  total: number;
}> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('marketing_actions')
    .select('channel')
    .eq('action_type', 'queued');

  if (error) throw new Error(`Failed to fetch routing stats: ${error.message}`);

  const byChannel: Record<string, number> = {};
  let total = 0;

  for (const row of (data ?? []) as { channel: string }[]) {
    byChannel[row.channel] = (byChannel[row.channel] ?? 0) + 1;
    total++;
  }

  return { byChannel, total };
}
