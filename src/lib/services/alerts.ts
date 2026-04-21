import { createServiceClient } from '@/lib/db/supabase-client';
import { sendEmail } from '@/lib/services/email-sender';
import { getEmitter } from '@/lib/hooks';
import { isFeatureEnabled } from '@/lib/feature-flags';
import type {
  AlertEvent,
  AlertType,
  AlertChannel,
  UserAlertPreferences,
  Agent,
  Contact,
  ContactIntelligence,
  ContactEvent,
  AgentProfile,
  AgentLicense,
} from '@/types';
import {
  getJobRun,
  createJobRun,
  completeJobRun,
  getStalenessConfigs,
} from './intelligence';

// ============================================================
// Alert CRUD
// ============================================================

export async function listAlerts(
  recipientId: string,
  filters: { alert_type?: string; status?: string; limit?: number; offset?: number }
): Promise<{ alerts: AlertEvent[]; total: number }> {
  const supabase = createServiceClient();
  const { limit = 50, offset = 0, alert_type, status } = filters;

  let query = supabase
    .from('alert_events')
    .select('*', { count: 'exact' })
    .eq('recipient_id', recipientId);

  if (alert_type) query = query.eq('alert_type', alert_type);
  if (status) query = query.eq('status', status);

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error(`Failed to list alerts: ${error.message}`);
  return { alerts: (data ?? []) as AlertEvent[], total: count ?? 0 };
}

export async function dismissAlert(id: string): Promise<AlertEvent> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('alert_events')
    .update({ status: 'dismissed' })
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(`Failed to dismiss alert: ${error.message}`);
  return data as AlertEvent;
}

// ============================================================
// Alert Preferences
// ============================================================

export async function getAlertPreferences(userId: string): Promise<UserAlertPreferences | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('user_alert_preferences')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to fetch preferences: ${error.message}`);
  }
  return (data as UserAlertPreferences) ?? null;
}

export async function upsertAlertPreferences(
  userId: string,
  prefs: Partial<Omit<UserAlertPreferences, 'user_id' | 'created_at' | 'updated_at'>>
): Promise<UserAlertPreferences> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('user_alert_preferences')
    .upsert({ user_id: userId, ...prefs }, { onConflict: 'user_id' })
    .select()
    .single();

  if (error) throw new Error(`Failed to upsert preferences: ${error.message}`);
  return data as UserAlertPreferences;
}

// ============================================================
// Alert Detection
// ============================================================

interface PendingAlert {
  contact_id: string;
  alert_type: AlertType;
  recipient_id: string;
  dedup_key: string;
  message: string;
}

function getWeekKey(date: Date): string {
  // ISO week: use the Monday of the current week
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  return d.toISOString().split('T')[0];
}

function getTodayKey(date: Date): string {
  return date.toISOString().split('T')[0];
}

export async function detectAlerts(now: Date = new Date()): Promise<PendingAlert[]> {
  const supabase = createServiceClient();
  const today = getTodayKey(now);
  const weekKey = getWeekKey(now);
  const alerts: PendingAlert[] = [];

  // Get admin agents for fallback recipient
  const { data: admins } = await supabase
    .from('agents')
    .select('id')
    .eq('role', 'admin')
    .eq('is_active', true)
    .limit(1);
  const adminId = admins?.[0]?.id;

  // 1. Hot lead alerts: temperature_change to hot in last 24h
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { data: hotEvents } = await supabase
    .from('contact_events')
    .select('contact_id')
    .eq('event_type', 'temperature_change')
    .eq('field_name', 'lead_temperature')
    .gte('created_at', oneDayAgo);

  if (hotEvents) {
    // Filter for new_value = hot (JSONB contains '"hot"')
    for (const evt of hotEvents) {
      const { data: contact } = await supabase
        .from('contacts')
        .select('id, lead_temperature, assigned_agent_id, first_name, last_name')
        .eq('id', evt.contact_id)
        .eq('lead_temperature', 'hot')
        .or('is_deleted.eq.false,is_deleted.is.null')
        .single();

      if (contact) {
        const recipientId = contact.assigned_agent_id ?? adminId;
        if (recipientId) {
          alerts.push({
            contact_id: contact.id,
            alert_type: 'hot_lead',
            recipient_id: recipientId,
            dedup_key: `${contact.id}:hot_lead:${today}`,
            message: `${contact.first_name} ${contact.last_name} just became a hot lead.`,
          });
        }
      }
    }
  }

  // 2. Stale lead alerts from contact_intelligence
  const { data: staleContacts } = await supabase
    .from('contact_intelligence')
    .select('contact_id')
    .eq('is_stale', true);

  if (staleContacts) {
    for (const intel of staleContacts) {
      const { data: contact } = await supabase
        .from('contacts')
        .select('id, assigned_agent_id, first_name, last_name, lead_temperature')
        .eq('id', intel.contact_id)
        .or('is_deleted.eq.false,is_deleted.is.null')
        .single();

      if (contact && contact.assigned_agent_id) {
        alerts.push({
          contact_id: contact.id,
          alert_type: 'stale_lead',
          recipient_id: contact.assigned_agent_id,
          dedup_key: `${contact.id}:stale_lead:${weekKey}`,
          message: `${contact.first_name} ${contact.last_name} is stale and needs follow-up.`,
        });
      }
    }
  }

  // 3. Score spike alerts: score_change with delta >= 10 in last 7 days
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: scoreEvents } = await supabase
    .from('contact_events')
    .select('contact_id, old_value, new_value')
    .eq('event_type', 'score_change')
    .eq('field_name', 'ncc_composite_score')
    .gte('created_at', sevenDaysAgo);

  if (scoreEvents) {
    for (const evt of scoreEvents) {
      const oldVal = parseNum(evt.old_value);
      const newVal = parseNum(evt.new_value);
      if (oldVal !== null && newVal !== null && (newVal - oldVal) >= 10) {
        const { data: contact } = await supabase
          .from('contacts')
          .select('id, assigned_agent_id, first_name, last_name')
          .eq('id', evt.contact_id)
          .or('is_deleted.eq.false,is_deleted.is.null')
          .single();

        if (contact) {
          const recipientId = contact.assigned_agent_id ?? adminId;
          if (recipientId) {
            alerts.push({
              contact_id: contact.id,
              alert_type: 'score_spike',
              recipient_id: recipientId,
              dedup_key: `${contact.id}:score_spike:${weekKey}`,
              message: `${contact.first_name} ${contact.last_name} score spiked from ${oldVal} to ${newVal}.`,
            });
          }
        }
      }
    }
  }

  // 4. Unassigned hot alerts
  const { data: unassignedHot } = await supabase
    .from('contacts')
    .select('id, first_name, last_name')
    .eq('lead_temperature', 'hot')
    .is('assigned_agent_id', null)
    .or('is_deleted.eq.false,is_deleted.is.null');

  if (unassignedHot && adminId) {
    for (const contact of unassignedHot) {
      alerts.push({
        contact_id: contact.id,
        alert_type: 'unassigned_hot',
        recipient_id: adminId,
        dedup_key: `${contact.id}:unassigned_hot:${today}`,
        message: `${contact.first_name} ${contact.last_name} is a hot lead with no assigned agent.`,
      });
    }
  }

  // --------------------------------------------------------
  // 5. Compliance alerts: license, E&O, CE
  // --------------------------------------------------------

  // Get all active agents with profiles
  const { data: activeAgents } = await supabase
    .from('agents')
    .select('id, first_name, last_name')
    .eq('is_active', true);

  if (activeAgents) {
    const { data: profiles } = await supabase
      .from('agent_profiles')
      .select('*');
    const profileMap = new Map((profiles ?? []).map((p: AgentProfile) => [p.agent_id, p]));

    const { data: allLicenses } = await supabase
      .from('agent_licenses')
      .select('*');
    const licensesByAgent = new Map<string, AgentLicense[]>();
    for (const lic of (allLicenses ?? []) as AgentLicense[]) {
      const existing = licensesByAgent.get(lic.agent_id) ?? [];
      existing.push(lic);
      licensesByAgent.set(lic.agent_id, existing);
    }

    const DAYS_60_MS = 60 * 24 * 60 * 60 * 1000;
    const DAYS_90_MS = 90 * 24 * 60 * 60 * 1000;

    for (const agent of activeAgents) {
      const profile = profileMap.get(agent.id) as AgentProfile | undefined;
      const recipientId = agent.id;
      const agentName = `${agent.first_name} ${agent.last_name}`;

      if (profile) {
        // License expiring/expired
        if (profile.license_expiration) {
          const expMs = new Date(profile.license_expiration).getTime();
          const nowMs = now.getTime();
          if (expMs < nowMs || (expMs - nowMs) <= DAYS_60_MS) {
            alerts.push({
              contact_id: agent.id,
              alert_type: 'license_expiring' as AlertType,
              recipient_id: recipientId,
              dedup_key: `${agent.id}:license_expiring:${weekKey}`,
              message: expMs < nowMs
                ? `${agentName}'s primary license has expired.`
                : `${agentName}'s primary license expires within 60 days.`,
            });
            // Also alert admins
            if (adminId && adminId !== recipientId) {
              alerts.push({
                contact_id: agent.id,
                alert_type: 'license_expiring' as AlertType,
                recipient_id: adminId,
                dedup_key: `${agent.id}:license_expiring:admin:${weekKey}`,
                message: expMs < nowMs
                  ? `${agentName}'s primary license has expired.`
                  : `${agentName}'s primary license expires within 60 days.`,
              });
            }
          }
        }

        // E&O expiring/expired
        if (profile.eo_expiration) {
          const expMs = new Date(profile.eo_expiration).getTime();
          const nowMs = now.getTime();
          if (expMs < nowMs || (expMs - nowMs) <= DAYS_60_MS) {
            alerts.push({
              contact_id: agent.id,
              alert_type: 'eo_expiring' as AlertType,
              recipient_id: recipientId,
              dedup_key: `${agent.id}:eo_expiring:${weekKey}`,
              message: expMs < nowMs
                ? `${agentName}'s E&O insurance has expired.`
                : `${agentName}'s E&O insurance expires within 60 days.`,
            });
            if (adminId && adminId !== recipientId) {
              alerts.push({
                contact_id: agent.id,
                alert_type: 'eo_expiring' as AlertType,
                recipient_id: adminId,
                dedup_key: `${agent.id}:eo_expiring:admin:${weekKey}`,
                message: expMs < nowMs
                  ? `${agentName}'s E&O insurance has expired.`
                  : `${agentName}'s E&O insurance expires within 60 days.`,
              });
            }
          }
        }

        // CE incomplete near deadline
        if (profile.ce_renewal_deadline) {
          const deadlineMs = new Date(profile.ce_renewal_deadline).getTime();
          const nowMs = now.getTime();
          const hoursNotMet = Number(profile.ce_hours_completed) < Number(profile.ce_hours_required);
          if (hoursNotMet && (deadlineMs < nowMs || (deadlineMs - nowMs) <= DAYS_90_MS)) {
            alerts.push({
              contact_id: agent.id,
              alert_type: 'ce_incomplete' as AlertType,
              recipient_id: recipientId,
              dedup_key: `${agent.id}:ce_incomplete:${weekKey}`,
              message: deadlineMs < nowMs
                ? `${agentName}'s CE deadline has passed with only ${profile.ce_hours_completed}/${profile.ce_hours_required} hours completed.`
                : `${agentName}'s CE deadline is within 90 days with only ${profile.ce_hours_completed}/${profile.ce_hours_required} hours completed.`,
            });
            if (adminId && adminId !== recipientId) {
              alerts.push({
                contact_id: agent.id,
                alert_type: 'ce_incomplete' as AlertType,
                recipient_id: adminId,
                dedup_key: `${agent.id}:ce_incomplete:admin:${weekKey}`,
                message: deadlineMs < nowMs
                  ? `${agentName}'s CE deadline has passed with only ${profile.ce_hours_completed}/${profile.ce_hours_required} hours completed.`
                  : `${agentName}'s CE deadline is within 90 days with only ${profile.ce_hours_completed}/${profile.ce_hours_required} hours completed.`,
              });
            }
          }
        }
      }

      // Multi-state license checks
      const agentLicenses = licensesByAgent.get(agent.id) ?? [];
      for (const lic of agentLicenses) {
        if (lic.license_expiration) {
          const expMs = new Date(lic.license_expiration).getTime();
          const nowMs = now.getTime();
          if (expMs < nowMs || (expMs - nowMs) <= DAYS_60_MS) {
            alerts.push({
              contact_id: agent.id,
              alert_type: 'license_expiring' as AlertType,
              recipient_id: recipientId,
              dedup_key: `${agent.id}:license_expiring:${lic.license_state}:${weekKey}`,
              message: expMs < nowMs
                ? `${agentName}'s ${lic.license_state} license has expired.`
                : `${agentName}'s ${lic.license_state} license expires within 60 days.`,
            });
          }
        }
      }
    }
  }

  return alerts;
}

// ============================================================
// Alert Creation + Delivery
// ============================================================

export async function createAndDeliverAlerts(
  pendingAlerts: PendingAlert[]
): Promise<{ created: number; delivered: number; duplicates: number }> {
  const supabase = createServiceClient();
  let created = 0;
  let delivered = 0;
  let duplicates = 0;

  // Collect unique recipient IDs for preferences lookup
  const recipientIds = [...new Set(pendingAlerts.map((a) => a.recipient_id))];
  const prefsMap = new Map<string, UserAlertPreferences>();

  for (const rid of recipientIds) {
    const prefs = await getAlertPreferences(rid);
    if (prefs) prefsMap.set(rid, prefs);
  }

  // Get recipient agent emails for email delivery
  const agentMap = new Map<string, Agent>();
  if (recipientIds.length > 0) {
    const { data: agents } = await supabase
      .from('agents')
      .select('*')
      .in('id', recipientIds);

    for (const agent of (agents ?? []) as Agent[]) {
      agentMap.set(agent.id, agent);
    }
  }

  for (const alert of pendingAlerts) {
    const prefs = prefsMap.get(alert.recipient_id);
    const alertTypes = prefs?.alert_types ?? ['hot_lead', 'stale_lead', 'score_spike', 'unassigned_hot', 'license_expiring', 'eo_expiring', 'ce_incomplete'];

    // Check if user has this alert type enabled
    if (!alertTypes.includes(alert.alert_type)) continue;

    const channels: AlertChannel[] = [];
    if (prefs?.email_enabled !== false) channels.push('email');
    if (prefs?.slack_enabled && prefs.slack_webhook_url) channels.push('slack');
    if (channels.length === 0) channels.push('email'); // Default to email

    for (const channel of channels) {
      // Try to insert — dedup_key UNIQUE constraint prevents duplicates
      const { data: inserted, error } = await supabase
        .from('alert_events')
        .insert({
          contact_id: alert.contact_id,
          alert_type: alert.alert_type,
          recipient_id: alert.recipient_id,
          channel,
          status: 'pending',
          dedup_key: `${alert.dedup_key}:${channel}`,
          message: alert.message,
        })
        .select()
        .single();

      if (error) {
        if (error.code === '23505') {
          // Duplicate — dedup_key constraint
          duplicates++;
          continue;
        }
        console.error(`Failed to create alert: ${error.message}`);
        continue;
      }

      created++;

      // Deliver
      const success = await deliverAlert(inserted as AlertEvent, agentMap, prefsMap);
      if (success) delivered++;
    }
  }

  // Retry previously failed/pending alerts
  const { data: pendingRetries } = await supabase
    .from('alert_events')
    .select('*')
    .in('status', ['pending', 'failed'])
    .neq('status', 'dismissed')
    .order('created_at', { ascending: true })
    .limit(100);

  if (pendingRetries) {
    for (const alert of pendingRetries as AlertEvent[]) {
      const success = await deliverAlert(alert, agentMap, prefsMap);
      if (success) delivered++;
    }
  }

  return { created, delivered, duplicates };
}

async function deliverAlert(
  alert: AlertEvent,
  agentMap: Map<string, Agent>,
  prefsMap: Map<string, UserAlertPreferences>
): Promise<boolean> {
  const supabase = createServiceClient();
  const agent = agentMap.get(alert.recipient_id);
  if (!agent) return false;

  let success = false;

  if (alert.channel === 'email') {
    const result = await sendEmail(
      agent.email,
      `NCC Alert: ${formatAlertType(alert.alert_type)}`,
      `<p>${alert.message}</p><p><a href="${process.env.NEXT_PUBLIC_APP_URL ?? ''}/dashboard/contacts">View in Dashboard</a></p>`
    );
    success = result.success;
  } else if (alert.channel === 'slack') {
    const prefs = prefsMap.get(alert.recipient_id);
    if (prefs?.slack_webhook_url) {
      try {
        const res = await fetch(prefs.slack_webhook_url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: alert.message }),
        });
        success = res.ok;
      } catch {
        success = false;
      }
    }
  }

  // Update status
  await supabase
    .from('alert_events')
    .update({
      status: success ? 'sent' : 'failed',
      sent_at: success ? new Date().toISOString() : null,
    })
    .eq('id', alert.id);

  return success;
}

function formatAlertType(type: AlertType): string {
  switch (type) {
    case 'hot_lead': return 'Hot Lead';
    case 'stale_lead': return 'Stale Lead';
    case 'score_spike': return 'Score Spike';
    case 'unassigned_hot': return 'Unassigned Hot Lead';
    case 'license_expiring': return 'License Expiring';
    case 'eo_expiring': return 'E&O Insurance Expiring';
    case 'ce_incomplete': return 'CE Hours Incomplete';
  }
}

function parseNum(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const s = typeof val === 'string' ? val.replace(/^"|"$/g, '') : String(val);
  const n = Number(s);
  return isNaN(n) ? null : n;
}

// ============================================================
// Run Alert Check Job (with idempotency)
// ============================================================

export async function runAlertCheckJob(): Promise<{
  created: number;
  delivered: number;
  duplicates: number;
  alreadyRan: boolean;
}> {
  const today = new Date().toISOString().split('T')[0];
  const jobName = 'check-alerts';

  const existing = await getJobRun(jobName, today);
  if (existing && existing.status === 'completed') {
    return { created: 0, delivered: 0, duplicates: 0, alreadyRan: true };
  }

  let jobRun;
  if (existing && existing.status === 'running') {
    jobRun = existing;
  } else {
    jobRun = await createJobRun(jobName, today);
  }

  try {
    const pendingAlerts = await detectAlerts();
    const result = await createAndDeliverAlerts(pendingAlerts);

    await completeJobRun(jobRun.id, result.created, 'completed', {
      delivered: result.delivered,
      duplicates: result.duplicates,
    });

    // Emit alert events for compliance and error types
    if (isFeatureEnabled('event_hooks')) {
      const complianceAlerts = pendingAlerts.filter(
        (a) => ['license_expiring', 'eo_expiring', 'ce_incomplete'].includes(a.alert_type)
      );
      if (complianceAlerts.length > 0) {
        getEmitter().emit('alert:compliance', {
          count: complianceAlerts.length,
          types: [...new Set(complianceAlerts.map((a) => a.alert_type))],
        }).catch(() => {});
      }
    }

    return { ...result, alreadyRan: false };
  } catch (err) {
    await completeJobRun(jobRun.id, 0, 'failed', {
      error: err instanceof Error ? err.message : 'Unknown error',
    });
    throw err;
  }
}
