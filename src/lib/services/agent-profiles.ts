import { createServiceClient } from '@/lib/db/supabase-client';
import type {
  AgentProfile,
  AgentProfileUpdate,
  AgentLicense,
  AgentLicenseInsert,
  ComplianceStatus,
} from '@/types';

// ============================================================
// Agent Profile CRUD
// ============================================================

export async function getProfile(agentId: string): Promise<AgentProfile | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('agent_profiles')
    .select('*')
    .eq('agent_id', agentId)
    .single();

  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to fetch agent profile: ${error.message}`);
  }
  return (data as AgentProfile) ?? null;
}

export async function upsertProfile(
  agentId: string,
  updates: AgentProfileUpdate
): Promise<AgentProfile> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('agent_profiles')
    .upsert({ agent_id: agentId, ...updates }, { onConflict: 'agent_id' })
    .select()
    .single();

  if (error) throw new Error(`Failed to upsert agent profile: ${error.message}`);
  return data as AgentProfile;
}

// ============================================================
// Agent Licenses CRUD
// ============================================================

export async function listLicenses(agentId: string): Promise<AgentLicense[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('agent_licenses')
    .select('*')
    .eq('agent_id', agentId)
    .order('is_primary', { ascending: false })
    .order('license_state');

  if (error) throw new Error(`Failed to list licenses: ${error.message}`);
  return (data ?? []) as AgentLicense[];
}

export async function addLicense(input: AgentLicenseInsert): Promise<AgentLicense> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('agent_licenses')
    .insert(input)
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error(`Agent already has a license for state ${input.license_state}`);
    }
    throw new Error(`Failed to add license: ${error.message}`);
  }
  return data as AgentLicense;
}

export async function removeLicense(licenseId: string, agentId: string): Promise<void> {
  const supabase = createServiceClient();
  const { error } = await supabase
    .from('agent_licenses')
    .delete()
    .eq('id', licenseId)
    .eq('agent_id', agentId);

  if (error) throw new Error(`Failed to remove license: ${error.message}`);
}

// ============================================================
// Compliance Status
// ============================================================

const DAYS_60 = 60 * 24 * 60 * 60 * 1000;
const DAYS_90 = 90 * 24 * 60 * 60 * 1000;

function isExpiringSoon(dateStr: string | null, thresholdMs: number): boolean {
  if (!dateStr) return false;
  const exp = new Date(dateStr).getTime();
  const now = Date.now();
  return exp > now && (exp - now) <= thresholdMs;
}

function isExpired(dateStr: string | null): boolean {
  if (!dateStr) return false;
  return new Date(dateStr).getTime() < Date.now();
}

export async function getComplianceStatusForAgent(
  agentId: string,
  agentName: string
): Promise<ComplianceStatus> {
  const profile = await getProfile(agentId);
  const licenses = await listLicenses(agentId);

  const issues: string[] = [];
  let licenseOk = true;
  let eoOk = true;
  let ceOk = true;

  if (profile) {
    // Primary license checks
    if (isExpired(profile.license_expiration)) {
      licenseOk = false;
      issues.push('Primary license is expired');
    } else if (isExpiringSoon(profile.license_expiration, DAYS_60)) {
      licenseOk = false;
      issues.push('Primary license expires within 60 days');
    }
    if (profile.license_status === 'expired') {
      licenseOk = false;
      if (!issues.some(i => i.includes('Primary license'))) {
        issues.push('Primary license status is expired');
      }
    }

    // E&O checks
    if (isExpired(profile.eo_expiration)) {
      eoOk = false;
      issues.push('E&O insurance is expired');
    } else if (isExpiringSoon(profile.eo_expiration, DAYS_60)) {
      eoOk = false;
      issues.push('E&O insurance expires within 60 days');
    }

    // CE checks
    if (profile.ce_renewal_deadline) {
      const deadlineSoon = isExpiringSoon(profile.ce_renewal_deadline, DAYS_90);
      const deadlinePassed = isExpired(profile.ce_renewal_deadline);
      const hoursNotMet = profile.ce_hours_completed < profile.ce_hours_required;

      if (deadlinePassed && hoursNotMet) {
        ceOk = false;
        issues.push(`CE deadline passed, only ${profile.ce_hours_completed}/${profile.ce_hours_required} hours completed`);
      } else if (deadlineSoon && hoursNotMet) {
        ceOk = false;
        issues.push(`CE deadline within 90 days, only ${profile.ce_hours_completed}/${profile.ce_hours_required} hours completed`);
      }
    }
  } else {
    // No profile at all: not necessarily non-compliant, just incomplete
    issues.push('No compliance profile on file');
    licenseOk = false;
  }

  // Multi-state license checks
  for (const lic of licenses) {
    if (isExpired(lic.license_expiration) || lic.license_status === 'expired') {
      licenseOk = false;
      issues.push(`${lic.license_state} license is expired`);
    } else if (isExpiringSoon(lic.license_expiration, DAYS_60)) {
      licenseOk = false;
      issues.push(`${lic.license_state} license expires within 60 days`);
    }
  }

  return {
    agent_id: agentId,
    agent_name: agentName,
    license_ok: licenseOk,
    eo_ok: eoOk,
    ce_ok: ceOk,
    issues,
  };
}

export async function getAllComplianceStatuses(): Promise<ComplianceStatus[]> {
  const supabase = createServiceClient();
  const { data: agents, error } = await supabase
    .from('agents')
    .select('id, first_name, last_name')
    .eq('is_active', true)
    .order('first_name');

  if (error) throw new Error(`Failed to fetch agents: ${error.message}`);

  const statuses: ComplianceStatus[] = [];
  for (const agent of agents ?? []) {
    const status = await getComplianceStatusForAgent(
      agent.id,
      `${agent.first_name} ${agent.last_name}`
    );
    statuses.push(status);
  }
  return statuses;
}
