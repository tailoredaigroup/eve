/**
 * Trajectory Capture — Types
 */

export interface TrajectoryStep {
  tool: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  durationMs: number;
  success: boolean;
  timestamp: string;
}

export interface Trajectory {
  id: string;
  agentId: string;
  contactId: string | null;
  steps: TrajectoryStep[];
  stepCount: number;
  skillCandidate: boolean;
  durationMs: number;
  createdAt: string;
}

export interface SkillCandidate {
  trajectoryId: string;
  patternDescription: string;
  toolsUsed: string[];
  averageDurationMs: number;
  successRate: number;
}
