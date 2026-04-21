/**
 * Trajectory Capture — Recorder
 *
 * Records steps during a Nat workflow.
 * Flags workflows with 5+ steps as skill candidates.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import type { TrajectoryStep, Trajectory } from './types';

const SKILL_CANDIDATE_THRESHOLD = 5;

export class TrajectoryRecorder {
  private agentId: string;
  private contactId: string | null;
  private steps: TrajectoryStep[] = [];
  private startTime: number;
  private finished = false;

  constructor(agentId: string, contactId?: string) {
    this.agentId = agentId;
    this.contactId = contactId ?? null;
    this.startTime = Date.now();
  }

  recordStep(step: Omit<TrajectoryStep, 'timestamp'>): void {
    if (this.finished) return;
    this.steps.push({
      ...step,
      timestamp: new Date().toISOString(),
    });
  }

  async finishRecording(): Promise<Trajectory | null> {
    if (this.finished) return null;
    this.finished = true;

    if (this.steps.length === 0) return null;

    const durationMs = Date.now() - this.startTime;
    const skillCandidate = this.steps.length >= SKILL_CANDIDATE_THRESHOLD;

    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from('trajectories')
      .insert({
        agent_id: this.agentId,
        contact_id: this.contactId,
        steps: this.steps,
        skill_candidate: skillCandidate,
        duration_ms: durationMs,
      })
      .select()
      .single();

    if (error) {
      console.error('[TrajectoryRecorder] Failed to save trajectory:', error.message);
      return null;
    }

    const row = data as {
      id: string;
      agent_id: string;
      contact_id: string | null;
      steps: TrajectoryStep[];
      step_count: number;
      skill_candidate: boolean;
      duration_ms: number;
      created_at: string;
    };

    return {
      id: row.id,
      agentId: row.agent_id,
      contactId: row.contact_id,
      steps: row.steps,
      stepCount: row.step_count,
      skillCandidate: row.skill_candidate,
      durationMs: row.duration_ms,
      createdAt: row.created_at,
    };
  }

  getStepCount(): number {
    return this.steps.length;
  }

  isSkillCandidate(): boolean {
    return this.steps.length >= SKILL_CANDIDATE_THRESHOLD;
  }
}

export { SKILL_CANDIDATE_THRESHOLD };
