/**
 * Silent Suppression — Digest Relevance Check
 *
 * Determines whether a digest has enough actionable content
 * to warrant delivery. Routine-only digests are saved but not sent.
 */

import type { DigestData } from './digest';

export interface SuppressionResult {
  suppress: boolean;
  reason: string | null;
}

/**
 * Check if a digest has actionable content worth delivering.
 * Returns suppress=true if all items are routine/low-priority.
 */
export function checkSuppression(data: DigestData): SuppressionResult {
  const actionableSignals: string[] = [];

  // Hot leads are always actionable
  if (data.newHotLeads.length > 0) {
    actionableSignals.push(`${data.newHotLeads.length} hot leads`);
  }

  // Stale leads above threshold are actionable
  if (data.staleLeadCount >= 5) {
    actionableSignals.push(`${data.staleLeadCount} stale leads`);
  }

  // Unacted alerts are actionable
  if (data.unactedAlertCount >= 3) {
    actionableSignals.push(`${data.unactedAlertCount} unacted alerts`);
  }

  // Agents needing coaching is actionable
  if (data.needsCoaching) {
    actionableSignals.push(`coaching: ${data.needsCoaching.name}`);
  }

  // Agents with uncontacted leads is actionable
  if (data.agentsWithUncontacted.length > 0) {
    actionableSignals.push(`${data.agentsWithUncontacted.length} agents with uncontacted leads`);
  }

  // Context notes with active flags are actionable
  if (data.contextNotes.length > 0) {
    actionableSignals.push(`${data.contextNotes.length} active context notes`);
  }

  if (actionableSignals.length === 0) {
    return {
      suppress: true,
      reason: 'All items routine: no hot leads, low stale count, no unacted alerts, no coaching needs',
    };
  }

  return { suppress: false, reason: null };
}
