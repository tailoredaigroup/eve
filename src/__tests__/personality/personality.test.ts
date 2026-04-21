import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getAgentPersonality,
  invalidatePersonalityCache,
  clearPersonalityCache,
} from '@/lib/personality/loader';
import { buildPersonalityBlock } from '@/lib/personality/prompt-builder';
import { DEFAULT_PERSONALITY, type AgentPersonality } from '@/lib/personality/types';
import { isFeatureEnabled } from '@/lib/feature-flags';

// Mock Supabase
const mockSingle = vi.fn();

vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          single: mockSingle,
        }),
      }),
    }),
  }),
}));

describe('Personality Layer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    clearPersonalityCache();
  });

  // --- DEFAULT_PERSONALITY ---

  describe('DEFAULT_PERSONALITY', () => {
    it('has voice description', () => {
      expect(DEFAULT_PERSONALITY.voiceDescription).toContain('realtor');
    });

    it('has communication style', () => {
      expect(DEFAULT_PERSONALITY.communicationStyle).toContain('Short sentences');
    });

    it('forbids em dashes and asterisks', () => {
      expect(DEFAULT_PERSONALITY.forbiddenPatterns).toContain('em dashes');
      expect(DEFAULT_PERSONALITY.forbiddenPatterns).toContain('asterisks');
    });

    it('requires first name greeting', () => {
      expect(DEFAULT_PERSONALITY.requiredPatterns).toContain('greet by first name on first message');
    });
  });

  // --- getAgentPersonality ---

  describe('getAgentPersonality', () => {
    it('loads from database when cache empty', async () => {
      mockSingle.mockResolvedValue({
        data: {
          id: 'p-1',
          agent_id: 'agent-1',
          voice_description: 'Casual and warm',
          communication_style: 'Short paragraphs',
          forbidden_patterns: ['jargon'],
          required_patterns: ['use emoji'],
        },
        error: null,
      });

      const personality = await getAgentPersonality('agent-1');

      expect(personality.voiceDescription).toBe('Casual and warm');
      expect(personality.communicationStyle).toBe('Short paragraphs');
      expect(personality.forbiddenPatterns).toContain('jargon');
    });

    it('returns default personality when none configured', async () => {
      mockSingle.mockResolvedValue({
        data: null,
        error: { code: 'PGRST116', message: 'not found' },
      });

      const personality = await getAgentPersonality('agent-no-config');

      expect(personality.voiceDescription).toBe(DEFAULT_PERSONALITY.voiceDescription);
      expect(personality.id).toBe('default');
    });

    it('uses cache on second call', async () => {
      mockSingle.mockResolvedValue({
        data: {
          id: 'p-2',
          agent_id: 'agent-2',
          voice_description: 'Formal',
          communication_style: null,
          forbidden_patterns: [],
          required_patterns: [],
        },
        error: null,
      });

      await getAgentPersonality('agent-2');
      await getAgentPersonality('agent-2');

      // Only one DB call despite two getAgentPersonality calls
      expect(mockSingle).toHaveBeenCalledTimes(1);
    });

    it('reloads after cache invalidation', async () => {
      mockSingle.mockResolvedValue({
        data: {
          id: 'p-3',
          agent_id: 'agent-3',
          voice_description: 'Original',
          communication_style: null,
          forbidden_patterns: [],
          required_patterns: [],
        },
        error: null,
      });

      await getAgentPersonality('agent-3');
      invalidatePersonalityCache('agent-3');

      mockSingle.mockResolvedValue({
        data: {
          id: 'p-3',
          agent_id: 'agent-3',
          voice_description: 'Updated',
          communication_style: null,
          forbidden_patterns: [],
          required_patterns: [],
        },
        error: null,
      });

      const personality = await getAgentPersonality('agent-3');
      expect(personality.voiceDescription).toBe('Updated');
      expect(mockSingle).toHaveBeenCalledTimes(2);
    });
  });

  // --- buildPersonalityBlock ---

  describe('buildPersonalityBlock', () => {
    it('builds personality block with all fields', () => {
      const personality: AgentPersonality = {
        id: 'p-1',
        agentId: 'agent-1',
        voiceDescription: 'Warm and direct',
        communicationStyle: 'Short sentences. Real estate shorthand.',
        forbiddenPatterns: ['em dashes', 'exclamation marks'],
        requiredPatterns: ['greet by first name'],
      };

      const block = buildPersonalityBlock(personality);

      expect(block).toContain('PERSONALITY CONFIGURATION');
      expect(block).toContain('Voice: Warm and direct');
      expect(block).toContain('Style: Short sentences');
      expect(block).toContain('Never use: em dashes, exclamation marks');
      expect(block).toContain('Always do: greet by first name');
    });

    it('omits null fields', () => {
      const personality: AgentPersonality = {
        id: 'p-2',
        agentId: 'agent-2',
        voiceDescription: null,
        communicationStyle: 'Terse',
        forbiddenPatterns: [],
        requiredPatterns: [],
      };

      const block = buildPersonalityBlock(personality);

      expect(block).not.toContain('Voice:');
      expect(block).toContain('Style: Terse');
      expect(block).not.toContain('Never use:');
      expect(block).not.toContain('Always do:');
    });

    it('truncates block exceeding 1500 chars', () => {
      const personality: AgentPersonality = {
        id: 'p-3',
        agentId: 'agent-3',
        voiceDescription: 'x'.repeat(600),
        communicationStyle: 'y'.repeat(600),
        forbiddenPatterns: Array.from({ length: 50 }, (_, i) => `pattern_${i}`),
        requiredPatterns: Array.from({ length: 50 }, (_, i) => `requirement_${i}`),
      };

      const block = buildPersonalityBlock(personality);
      expect(block.length).toBeLessThanOrEqual(1500);
      expect(block).toMatch(/\.\.\.$/);
    });
  });

  // --- Feature Flag ---

  describe('Feature Flag', () => {
    it('personality_layer is enabled by default', () => {
      expect(isFeatureEnabled('personality_layer')).toBe(true);
    });

    it('can be disabled via environment variable', () => {
      vi.stubEnv('FEATURE_FLAG_PERSONALITY_LAYER', 'false');
      expect(isFeatureEnabled('personality_layer')).toBe(false);
    });
  });
});
