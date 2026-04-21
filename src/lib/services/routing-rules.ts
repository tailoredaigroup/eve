import { createServiceClient } from '@/lib/db/supabase-client';
import type { RoutingRule, RoutingRuleInsert } from '@/types';

const TABLE = 'routing_rules';

export async function listRoutingRules(): Promise<RoutingRule[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .order('priority', { ascending: false });

  if (error) throw new Error(`Failed to list routing rules: ${error.message}`);
  return (data ?? []) as RoutingRule[];
}

export async function getRoutingRule(id: string): Promise<RoutingRule | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('id', id)
    .single();

  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to fetch routing rule: ${error.message}`);
  }
  return (data as RoutingRule) ?? null;
}

export async function createRoutingRule(input: RoutingRuleInsert): Promise<RoutingRule> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .insert(input)
    .select()
    .single();

  if (error) throw new Error(`Failed to create routing rule: ${error.message}`);
  return data as RoutingRule;
}

export async function updateRoutingRule(
  id: string,
  input: Partial<RoutingRuleInsert>
): Promise<RoutingRule> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(`Failed to update routing rule: ${error.message}`);
  return data as RoutingRule;
}

export async function deleteRoutingRule(id: string): Promise<void> {
  const supabase = createServiceClient();
  const { error } = await supabase.from(TABLE).delete().eq('id', id);

  if (error) throw new Error(`Failed to delete routing rule: ${error.message}`);
}

export async function toggleRoutingRule(id: string, isActive: boolean): Promise<RoutingRule> {
  return updateRoutingRule(id, { is_active: isActive } as Partial<RoutingRuleInsert>);
}
