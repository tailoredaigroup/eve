import { describe, it, expect, vi, beforeEach } from 'vitest';
import { assembleContext } from '@/lib/context/assembler';
import {
  BROKERAGE_CHAR_LIMIT,
  TEAM_CHAR_LIMIT,
  AGENT_CHAR_LIMIT,
  TOTAL_CONTEXT_BUDGET,
  type ContextLayer,
  type ContextStack,
} from '@/lib/context/types';
import { isFeatureEnabled } from '@/lib/feature-flags';

describe('Hierarchical Context', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  // --- Constants ---

  describe('Constants', () => {
    it('has correct budget values', () => {
      expect(BROKERAGE_CHAR_LIMIT).toBe(1500);
      expect(TEAM_CHAR_LIMIT).toBe(1000);
      expect(AGENT_CHAR_LIMIT).toBe(500);
      expect(TOTAL_CONTEXT_BUDGET).toBe(3000);
    });
  });

  // --- assembleContext ---

  describe('assembleContext', () => {
    it('assembles all three layers', () => {
      const stack: ContextStack = {
        layers: [
          { name: 'brokerage', content: 'NCC is a brokerage', charLimit: 1500, charUsed: 19 },
          { name: 'sales', content: 'Sales team guidelines', charLimit: 1000, charUsed: 21 },
          { name: 'agent', content: 'Agent preferences here', charLimit: 500, charUsed: 22 },
        ],
        totalChars: 62,
        totalBudget: 3000,
      };

      const result = assembleContext(stack);

      expect(result).toContain('[BROKERAGE]');
      expect(result).toContain('NCC is a brokerage');
      expect(result).toContain('[SALES]');
      expect(result).toContain('Sales team guidelines');
      expect(result).toContain('[AGENT]');
      expect(result).toContain('Agent preferences here');
    });

    it('skips empty layers', () => {
      const stack: ContextStack = {
        layers: [
          { name: 'brokerage', content: 'NCC context', charLimit: 1500, charUsed: 11 },
          { name: 'team', content: '', charLimit: 1000, charUsed: 0 },
          { name: 'agent', content: 'Agent context', charLimit: 500, charUsed: 13 },
        ],
        totalChars: 24,
        totalBudget: 3000,
      };

      const result = assembleContext(stack);

      expect(result).toContain('[BROKERAGE]');
      expect(result).not.toContain('[TEAM]');
      expect(result).toContain('[AGENT]');
    });

    it('truncates layer exceeding budget', () => {
      const longContent = 'x'.repeat(2000);
      const stack: ContextStack = {
        layers: [
          { name: 'brokerage', content: longContent, charLimit: 1500, charUsed: 2000 },
        ],
        totalChars: 2000,
        totalBudget: 3000,
      };

      const result = assembleContext(stack);

      expect(result).toContain('[truncated: over budget by 500 chars]');
      // The truncated content should be 1500 chars + the truncation note
      const contentPart = result.replace('[BROKERAGE]\n', '');
      expect(contentPart.startsWith('x'.repeat(100))).toBe(true);
    });

    it('does not truncate layer within budget', () => {
      const stack: ContextStack = {
        layers: [
          { name: 'brokerage', content: 'Short content', charLimit: 1500, charUsed: 13 },
        ],
        totalChars: 13,
        totalBudget: 3000,
      };

      const result = assembleContext(stack);
      expect(result).not.toContain('[truncated');
    });

    it('returns empty string for all-empty stack', () => {
      const stack: ContextStack = {
        layers: [
          { name: 'brokerage', content: '', charLimit: 1500, charUsed: 0 },
          { name: 'team', content: '', charLimit: 1000, charUsed: 0 },
          { name: 'agent', content: '', charLimit: 500, charUsed: 0 },
        ],
        totalChars: 0,
        totalBudget: 3000,
      };

      const result = assembleContext(stack);
      expect(result).toBe('');
    });

    it('handles single layer correctly', () => {
      const stack: ContextStack = {
        layers: [
          { name: 'brokerage', content: 'Only brokerage', charLimit: 1500, charUsed: 14 },
        ],
        totalChars: 14,
        totalBudget: 3000,
      };

      const result = assembleContext(stack);
      expect(result).toBe('[BROKERAGE]\nOnly brokerage');
    });

    it('separates layers with double newline', () => {
      const stack: ContextStack = {
        layers: [
          { name: 'brokerage', content: 'Layer 1', charLimit: 1500, charUsed: 7 },
          { name: 'agent', content: 'Layer 2', charLimit: 500, charUsed: 7 },
        ],
        totalChars: 14,
        totalBudget: 3000,
      };

      const result = assembleContext(stack);
      expect(result).toContain('\n\n');
    });

    it('uppercases layer names in headers', () => {
      const stack: ContextStack = {
        layers: [
          { name: 'my-team', content: 'Team context', charLimit: 1000, charUsed: 12 },
        ],
        totalChars: 12,
        totalBudget: 3000,
      };

      const result = assembleContext(stack);
      expect(result).toContain('[MY-TEAM]');
    });

    it('correctly calculates truncation amount', () => {
      const content = 'a'.repeat(600);
      const stack: ContextStack = {
        layers: [
          { name: 'agent', content, charLimit: 500, charUsed: 600 },
        ],
        totalChars: 600,
        totalBudget: 3000,
      };

      const result = assembleContext(stack);
      expect(result).toContain('over budget by 100 chars');
    });
  });

  // --- Feature Flag ---

  describe('Feature Flag', () => {
    it('hierarchical_context is enabled by default', () => {
      expect(isFeatureEnabled('hierarchical_context')).toBe(true);
    });

    it('can be disabled via environment variable', () => {
      vi.stubEnv('FEATURE_FLAG_HIERARCHICAL_CONTEXT', 'false');
      expect(isFeatureEnabled('hierarchical_context')).toBe(false);
    });
  });
});
