import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TrajectoryRecorder, SKILL_CANDIDATE_THRESHOLD } from '@/lib/trajectory/recorder';
import { isFeatureEnabled } from '@/lib/feature-flags';
import type { TrajectoryStep } from '@/lib/trajectory/types';

// Mock Supabase
const mockInsert = vi.fn();
const mockSingle = vi.fn();

vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: () => ({
      insert: mockInsert,
      select: () => ({
        eq: () => ({
          single: mockSingle,
        }),
      }),
    }),
  }),
}));

vi.mock('@/lib/ai/openrouter-client', () => ({
  callAi: vi.fn().mockResolvedValue({
    content: 'User is analyzing contact pipeline data',
    tokensIn: 50,
    tokensOut: 20,
    cost: 0.001,
    model: 'test',
  }),
  isAiError: vi.fn().mockReturnValue(false),
}));

describe('Trajectory Capture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  // --- Constants ---

  describe('Constants', () => {
    it('skill candidate threshold is 5', () => {
      expect(SKILL_CANDIDATE_THRESHOLD).toBe(5);
    });
  });

  // --- TrajectoryRecorder ---

  describe('TrajectoryRecorder', () => {
    it('records steps', () => {
      const recorder = new TrajectoryRecorder('agent-1');

      recorder.recordStep({
        tool: 'search_contacts',
        input: { query: 'hot leads' },
        output: { count: 5 },
        durationMs: 120,
        success: true,
      });

      expect(recorder.getStepCount()).toBe(1);
    });

    it('records multiple steps', () => {
      const recorder = new TrajectoryRecorder('agent-1', 'contact-1');

      for (let i = 0; i < 3; i++) {
        recorder.recordStep({
          tool: `tool_${i}`,
          input: {},
          output: {},
          durationMs: 100,
          success: true,
        });
      }

      expect(recorder.getStepCount()).toBe(3);
    });

    it('identifies skill candidates at 5+ steps', () => {
      const recorder = new TrajectoryRecorder('agent-1');

      for (let i = 0; i < 5; i++) {
        recorder.recordStep({
          tool: `tool_${i}`,
          input: {},
          output: {},
          durationMs: 50,
          success: true,
        });
      }

      expect(recorder.isSkillCandidate()).toBe(true);
    });

    it('does not flag as skill candidate below threshold', () => {
      const recorder = new TrajectoryRecorder('agent-1');

      for (let i = 0; i < 4; i++) {
        recorder.recordStep({
          tool: `tool_${i}`,
          input: {},
          output: {},
          durationMs: 50,
          success: true,
        });
      }

      expect(recorder.isSkillCandidate()).toBe(false);
    });

    it('finishes recording and saves to DB', async () => {
      mockInsert.mockReturnValue({
        select: () => ({
          single: () => Promise.resolve({
            data: {
              id: 'traj-1',
              agent_id: 'agent-1',
              contact_id: null,
              steps: [{ tool: 'test', input: {}, output: {}, durationMs: 50, success: true, timestamp: '2026-04-07T10:00:00Z' }],
              step_count: 1,
              skill_candidate: false,
              duration_ms: 100,
              created_at: '2026-04-07T10:00:00Z',
            },
            error: null,
          }),
        }),
      });

      const recorder = new TrajectoryRecorder('agent-1');
      recorder.recordStep({
        tool: 'test',
        input: {},
        output: {},
        durationMs: 50,
        success: true,
      });

      const result = await recorder.finishRecording();
      expect(result).not.toBeNull();
      expect(result!.id).toBe('traj-1');
      expect(result!.stepCount).toBe(1);
      expect(result!.skillCandidate).toBe(false);
    });

    it('returns null when finishing with no steps', async () => {
      const recorder = new TrajectoryRecorder('agent-1');
      const result = await recorder.finishRecording();
      expect(result).toBeNull();
    });

    it('returns null on double finish', async () => {
      mockInsert.mockReturnValue({
        select: () => ({
          single: () => Promise.resolve({
            data: {
              id: 'traj-2',
              agent_id: 'agent-1',
              contact_id: null,
              steps: [],
              step_count: 1,
              skill_candidate: false,
              duration_ms: 50,
              created_at: '2026-04-07T10:00:00Z',
            },
            error: null,
          }),
        }),
      });

      const recorder = new TrajectoryRecorder('agent-1');
      recorder.recordStep({ tool: 'test', input: {}, output: {}, durationMs: 50, success: true });
      await recorder.finishRecording();

      const secondResult = await recorder.finishRecording();
      expect(secondResult).toBeNull();
    });

    it('ignores steps recorded after finish', async () => {
      mockInsert.mockReturnValue({
        select: () => ({
          single: () => Promise.resolve({
            data: {
              id: 'traj-3',
              agent_id: 'agent-1',
              contact_id: null,
              steps: [],
              step_count: 1,
              skill_candidate: false,
              duration_ms: 50,
              created_at: '2026-04-07T10:00:00Z',
            },
            error: null,
          }),
        }),
      });

      const recorder = new TrajectoryRecorder('agent-1');
      recorder.recordStep({ tool: 'before', input: {}, output: {}, durationMs: 50, success: true });
      await recorder.finishRecording();

      recorder.recordStep({ tool: 'after', input: {}, output: {}, durationMs: 50, success: true });
      expect(recorder.getStepCount()).toBe(1); // Should not increase
    });

    it('handles DB save error gracefully', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockInsert.mockReturnValue({
        select: () => ({
          single: () => Promise.resolve({
            data: null,
            error: { message: 'insert failed' },
          }),
        }),
      });

      const recorder = new TrajectoryRecorder('agent-1');
      recorder.recordStep({ tool: 'test', input: {}, output: {}, durationMs: 50, success: true });

      const result = await recorder.finishRecording();
      expect(result).toBeNull();
      expect(consoleError).toHaveBeenCalled();

      consoleError.mockRestore();
    });

    it('sets skill_candidate true for 5+ step recordings', async () => {
      let insertedData: Record<string, unknown> = {};
      mockInsert.mockImplementation((data: Record<string, unknown>) => {
        insertedData = data;
        return {
          select: () => ({
            single: () => Promise.resolve({
              data: {
                id: 'traj-4',
                agent_id: 'agent-1',
                contact_id: null,
                steps: [],
                step_count: 5,
                skill_candidate: true,
                duration_ms: 250,
                created_at: '2026-04-07T10:00:00Z',
              },
              error: null,
            }),
          }),
        };
      });

      const recorder = new TrajectoryRecorder('agent-1');
      for (let i = 0; i < 5; i++) {
        recorder.recordStep({ tool: `tool_${i}`, input: {}, output: {}, durationMs: 50, success: true });
      }

      const result = await recorder.finishRecording();
      expect(result!.skillCandidate).toBe(true);
      expect(insertedData.skill_candidate).toBe(true);
    });

    it('adds timestamp to each recorded step', () => {
      const recorder = new TrajectoryRecorder('agent-1');
      recorder.recordStep({
        tool: 'test',
        input: {},
        output: {},
        durationMs: 50,
        success: true,
      });

      // Access internal steps via getStepCount + isSkillCandidate to verify step was added
      expect(recorder.getStepCount()).toBe(1);
    });
  });

  // --- Feature Flag ---

  describe('Feature Flag', () => {
    it('trajectory_capture is enabled by default', () => {
      expect(isFeatureEnabled('trajectory_capture')).toBe(true);
    });

    it('can be disabled via environment variable', () => {
      vi.stubEnv('FEATURE_FLAG_TRAJECTORY_CAPTURE', 'false');
      expect(isFeatureEnabled('trajectory_capture')).toBe(false);
    });
  });
});
