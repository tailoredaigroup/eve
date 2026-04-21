/**
 * Boot Automation — Types
 */

export interface BootStep {
  name: string;
  timeoutMs: number;
  required: boolean;
}

export interface BootChecklist {
  steps: BootStep[];
}

export interface BootStepResult {
  name: string;
  success: boolean;
  durationMs: number;
  error?: string;
  data?: Record<string, unknown>;
}

export interface BootResult {
  agentId: string;
  steps: BootStepResult[];
  overallPass: boolean;
  durationMs: number;
  completedAt: string;
}

export interface BootConfig {
  id: string;
  agentId: string;
  bootTime: string;
  enabled: boolean;
  steps: string[];
  lastBootAt: string | null;
  lastBootResult: BootResult | null;
}
