/**
 * Feature Flags
 *
 * Application-level feature flag system. Flags default to enabled
 * and can be disabled via environment variables: FEATURE_FLAG_{NAME}=false
 */

export type FeatureFlag =
  | 'event_hooks'
  | 'session_search'
  | 'memory_budget'
  | 'silent_suppression'
  | 'boot_automation'
  | 'personality_layer'
  | 'hierarchical_context'
  | 'trajectory_capture';

const FLAG_DEFAULTS: Record<FeatureFlag, boolean> = {
  event_hooks: true,
  session_search: true,
  memory_budget: true,
  silent_suppression: true,
  boot_automation: true,
  personality_layer: true,
  hierarchical_context: true,
  trajectory_capture: true,
};

export function isFeatureEnabled(flag: FeatureFlag): boolean {
  const envKey = `FEATURE_FLAG_${flag.toUpperCase()}`;
  const envVal = process.env[envKey];
  if (envVal === 'false' || envVal === '0') return false;
  if (envVal === 'true' || envVal === '1') return true;
  return FLAG_DEFAULTS[flag];
}
