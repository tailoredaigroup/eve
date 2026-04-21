/**
 * Overnight Batch Triggers
 *
 * Evaluates contacts against trigger conditions to determine
 * which actions to generate for each agent's daily queue.
 */

import type { Contact, ActionType, ActionPriority } from '@/types';

export interface TriggeredAction {
  contact: Contact;
  actionType: ActionType;
  priority: ActionPriority;
  triggerReason: string;
  messageTone: 'professional' | 'friendly' | 'urgent';
}

function daysSince(timestamp: string | null): number {
  if (!timestamp) return Infinity;
  return Math.floor((Date.now() - new Date(timestamp).getTime()) / (1000 * 60 * 60 * 24));
}

/**
 * Evaluate a single contact against all trigger conditions.
 * Returns triggered actions (may return multiple for one contact).
 */
export function evaluateTriggers(
  contact: Contact,
  previousScore: number | null
): TriggeredAction[] {
  if (contact.do_not_contact) return [];

  const actions: TriggeredAction[] = [];
  const score = contact.ncc_composite_score ?? 0;
  const temp = contact.lead_temperature;
  const daysSinceContact = daysSince(contact.last_agent_contact);
  const daysSinceCreated = daysSince(contact.created_at);

  // URGENT: Hot lead with no contact in 48+ hours
  if (temp === 'hot' && daysSinceContact >= 2) {
    if (contact.email && contact.email_opted_in) {
      actions.push({
        contact, actionType: 'email', priority: 'urgent',
        triggerReason: `Hot lead (score ${score}), no contact in ${daysSinceContact} days`,
        messageTone: 'urgent',
      });
    }
    if (contact.phone) {
      actions.push({
        contact, actionType: 'call', priority: 'urgent',
        triggerReason: `Hot lead (score ${score}), no contact in ${daysSinceContact} days`,
        messageTone: 'professional',
      });
    }
  }

  // URGENT: New lead (created in last 24 hours)
  if (daysSinceCreated <= 1 && temp !== 'dead') {
    if (contact.email && contact.email_opted_in) {
      actions.push({
        contact, actionType: 'email', priority: 'urgent',
        triggerReason: `New lead imported today (score ${score})`,
        messageTone: 'friendly',
      });
    }
    if (contact.phone) {
      actions.push({
        contact, actionType: 'call', priority: 'urgent',
        triggerReason: `New lead imported today (score ${score})`,
        messageTone: 'friendly',
      });
    }
  }

  // URGENT: Score increased by 15+ points
  if (previousScore !== null && score - previousScore >= 15) {
    if (contact.email && contact.email_opted_in) {
      actions.push({
        contact, actionType: 'email', priority: 'urgent',
        triggerReason: `Score jumped from ${previousScore} to ${score} (+${score - previousScore})`,
        messageTone: 'professional',
      });
    }
  }

  // Skip routine triggers if we already have urgent actions for this contact
  if (actions.length > 0) return actions;

  // ROUTINE: Warm lead nurture window (7+ days since last contact, or never contacted)
  if (temp === 'warm' && daysSinceContact >= 7) {
    if (contact.email && contact.email_opted_in) {
      actions.push({
        contact, actionType: 'email', priority: 'routine',
        triggerReason: `Warm lead (score ${score}), ${daysSinceContact} days since last contact — nurture window`,
        messageTone: 'friendly',
      });
    }
  }

  // ROUTINE: High equity + long ownership, no contact in 30+ days
  if (
    (contact.equity_percentage ?? 0) >= 50 &&
    (contact.years_owned ?? 0) >= 7 &&
    daysSinceContact >= 30
  ) {
    if (contact.email && contact.email_opted_in && actions.length === 0) {
      actions.push({
        contact, actionType: 'email', priority: 'routine',
        triggerReason: `High equity (${contact.equity_percentage}%), owned ${contact.years_owned} years, no contact in ${daysSinceContact} days`,
        messageTone: 'professional',
      });
    }
  }

  // ROUTINE: Cool lead re-engagement (30+ days no activity)
  if (temp === 'cool' && daysSinceContact >= 30 && contact.email && contact.phone) {
    if (contact.email_opted_in && actions.length === 0) {
      actions.push({
        contact, actionType: 'email', priority: 'routine',
        triggerReason: `Cool lead (score ${score}), ${daysSinceContact} days inactive — re-engagement opportunity`,
        messageTone: 'friendly',
      });
    }
  }

  // ROUTINE: Cold reactivation (90+ days, valid email)
  // Marked with special flag so batch processor can cap at 3 per agent
  if (temp === 'cold' && daysSinceContact >= 90 && contact.email && contact.email_opted_in) {
    if (actions.length === 0) {
      actions.push({
        contact, actionType: 'email', priority: 'routine',
        triggerReason: `Cold lead reactivation — ${daysSinceContact} days since last contact`,
        messageTone: 'friendly',
      });
    }
  }

  return actions;
}

/**
 * Prioritize and cap actions for a single agent.
 * - Max 15 total actions
 * - Max 3 cold reactivation emails
 * - Urgent before routine, sorted by score within each tier
 */
export function prioritizeActions(actions: TriggeredAction[]): TriggeredAction[] {
  const urgent = actions
    .filter(a => a.priority === 'urgent')
    .sort((a, b) => (b.contact.ncc_composite_score ?? 0) - (a.contact.ncc_composite_score ?? 0));

  const routine = actions
    .filter(a => a.priority === 'routine')
    .sort((a, b) => (b.contact.ncc_composite_score ?? 0) - (a.contact.ncc_composite_score ?? 0));

  // Cap cold reactivations at 3
  let coldCount = 0;
  const cappedRoutine = routine.filter(a => {
    if (a.triggerReason.includes('Cold lead reactivation')) {
      coldCount++;
      return coldCount <= 3;
    }
    return true;
  });

  const combined = [...urgent, ...cappedRoutine];
  return combined.slice(0, 15);
}
