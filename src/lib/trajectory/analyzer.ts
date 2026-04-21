/**
 * Trajectory Capture — Analyzer
 *
 * Analyzes a trajectory to produce a SkillCandidate description.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import { callAi, isAiError } from '@/lib/ai/openrouter-client';
import type { TrajectoryStep, SkillCandidate } from './types';

export async function analyzeTrajectory(trajectoryId: string): Promise<SkillCandidate | null> {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from('trajectories')
    .select('*')
    .eq('id', trajectoryId)
    .single();

  if (error || !data) {
    console.error('[TrajectoryAnalyzer] Trajectory not found:', trajectoryId);
    return null;
  }

  const row = data as {
    id: string;
    steps: TrajectoryStep[];
    duration_ms: number;
  };

  const steps = row.steps;
  const toolsUsed = [...new Set(steps.map((s) => s.tool))];
  const successCount = steps.filter((s) => s.success).length;
  const successRate = steps.length > 0 ? successCount / steps.length : 0;
  const averageDurationMs = steps.length > 0
    ? steps.reduce((sum, s) => sum + s.durationMs, 0) / steps.length
    : 0;

  // Use AI to describe the pattern
  const stepSummary = steps
    .map((s, i) => `${i + 1}. ${s.tool}(${JSON.stringify(s.input)}) => ${s.success ? 'ok' : 'fail'}`)
    .join('\n');

  const aiResult = await callAi(
    [
      {
        role: 'system',
        content: 'Analyze this workflow trajectory and describe the pattern in one sentence. What is the user trying to accomplish? Plain text only.',
      },
      { role: 'user', content: stepSummary },
    ],
    'system',
    'trajectory_analysis',
    { temperature: 0.1, maxTokens: 150 }
  );

  const patternDescription = isAiError(aiResult)
    ? `${steps.length}-step workflow using ${toolsUsed.join(', ')}`
    : aiResult.content;

  return {
    trajectoryId: row.id,
    patternDescription,
    toolsUsed,
    averageDurationMs: Math.round(averageDurationMs),
    successRate: Math.round(successRate * 100) / 100,
  };
}
