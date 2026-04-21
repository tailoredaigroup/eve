import { describe, it, expect } from 'vitest';
import {
  extractNumbers,
  containsNumber,
  containsConfidentLanguage,
  containsMarkdown,
  containsEmDash,
  getDataAgeDays,
  evalNatResponse,
} from '@/lib/ai/eval-gates';
import type { NatToolResult } from '@/lib/ai/nat-tools';

const NOW = new Date('2026-04-02T12:00:00Z');

function makeToolResult(data: unknown, queriedAt = '2026-04-02T12:00:00Z'): NatToolResult {
  return { tool: 'test', data, queriedAt };
}

describe('Eval Gates', () => {
  // =====================================================
  // Number Extraction
  // =====================================================

  describe('extractNumbers', () => {
    it('extracts integers from text', () => {
      expect(extractNumbers('There are 15 stale leads')).toContain(15);
    });

    it('extracts decimals', () => {
      expect(extractNumbers('Response time is 3.5 days')).toContain(3.5);
    });

    it('ignores trivial numbers 0 and 1', () => {
      const nums = extractNumbers('There are 0 errors and 1 warning');
      expect(nums).not.toContain(0);
      expect(nums).not.toContain(1);
    });

    it('returns empty for text without numbers', () => {
      expect(extractNumbers('No numbers here')).toHaveLength(0);
    });
  });

  // =====================================================
  // Number Verification
  // =====================================================

  describe('containsNumber', () => {
    it('finds number in nested object', () => {
      expect(containsNumber({ score: 85, name: 'test' }, 85)).toBe(true);
    });

    it('finds number in array', () => {
      expect(containsNumber([{ value: 42 }], 42)).toBe(true);
    });

    it('finds rounded number', () => {
      expect(containsNumber({ score: 84.7 }, 85)).toBe(true);
    });

    it('finds number in string value', () => {
      expect(containsNumber('"50"', 50)).toBe(true);
    });

    it('returns false for missing number', () => {
      expect(containsNumber({ score: 85 }, 99)).toBe(false);
    });

    it('handles null/undefined', () => {
      expect(containsNumber(null, 5)).toBe(false);
      expect(containsNumber(undefined, 5)).toBe(false);
    });
  });

  // =====================================================
  // Confidence Language
  // =====================================================

  describe('containsConfidentLanguage', () => {
    it('detects "consistently"', () => {
      expect(containsConfidentLanguage('This agent has consistently performed well')).toBe(true);
    });

    it('detects "the data shows"', () => {
      expect(containsConfidentLanguage('The data shows a clear trend')).toBe(true);
    });

    it('does not flag early signal language', () => {
      expect(containsConfidentLanguage('It looks like there may be a pattern forming')).toBe(false);
    });

    it('does not flag neutral language', () => {
      expect(containsConfidentLanguage('There are 15 stale leads right now')).toBe(false);
    });
  });

  // =====================================================
  // Markdown Detection
  // =====================================================

  describe('containsMarkdown', () => {
    it('detects bold markers', () => {
      expect(containsMarkdown('This is **bold** text')).toBe(true);
    });

    it('detects heading markers', () => {
      expect(containsMarkdown('## Heading')).toBe(true);
    });

    it('detects code blocks', () => {
      expect(containsMarkdown('```code```')).toBe(true);
    });

    it('does not flag plain text', () => {
      expect(containsMarkdown('Just plain text here')).toBe(false);
    });
  });

  // =====================================================
  // Em Dash Detection
  // =====================================================

  describe('containsEmDash', () => {
    it('detects unicode em dash', () => {
      expect(containsEmDash('This contact \u2014 needs attention')).toBe(true);
    });

    it('detects triple hyphen', () => {
      expect(containsEmDash('This contact --- needs attention')).toBe(true);
    });

    it('does not flag regular hyphens', () => {
      expect(containsEmDash('This is a well-known contact')).toBe(false);
    });
  });

  // =====================================================
  // Data Age
  // =====================================================

  describe('getDataAgeDays', () => {
    it('computes days from oldest data point', () => {
      const results = [
        makeToolResult({ created_at: '2026-03-20T00:00:00Z' }),
      ];
      expect(getDataAgeDays(results, NOW)).toBe(13);
    });

    it('returns 0 when no data timestamps found', () => {
      const results = [makeToolResult({ value: 42 })];
      expect(getDataAgeDays(results, NOW)).toBe(0);
    });
  });

  // =====================================================
  // Full Eval Pipeline
  // =====================================================

  describe('evalNatResponse', () => {
    it('passes clean response with matching data', () => {
      const result = evalNatResponse(
        'There are 15 stale leads that need follow-up.',
        [makeToolResult([{ count: 15 }])],
        NOW
      );
      expect(result.pass).toBe(true);
    });

    it('fails response with unverified number', () => {
      const result = evalNatResponse(
        'There are 99 stale leads.',
        [makeToolResult([{ count: 15 }])],
        NOW
      );
      expect(result.pass).toBe(false);
      expect(result.gate).toBe('numerical_verification');
      expect(result.reason).toContain('99');
    });

    it('fails response with markdown', () => {
      const result = evalNatResponse(
        '**Bold text** in response',
        [],
        NOW
      );
      expect(result.pass).toBe(false);
      expect(result.gate).toBe('markdown');
    });

    it('fails response with em dash', () => {
      const result = evalNatResponse(
        'Contact \u2014 needs attention',
        [],
        NOW
      );
      expect(result.pass).toBe(false);
      expect(result.gate).toBe('em_dash');
    });

    it('fails confident language with less than 30 days of data', () => {
      const result = evalNatResponse(
        'The data shows this agent consistently performs well.',
        [makeToolResult({ created_at: '2026-03-25T00:00:00Z' })], // 8 days old
        NOW
      );
      expect(result.pass).toBe(false);
      expect(result.gate).toBe('confidence_calibration');
    });

    it('allows confident language with 90+ days of data', () => {
      const result = evalNatResponse(
        'The data shows this agent consistently performs well.',
        [makeToolResult({ created_at: '2025-12-01T00:00:00Z' })], // 122 days old
        NOW
      );
      expect(result.pass).toBe(true);
    });

    it('passes response with no numbers', () => {
      const result = evalNatResponse(
        'Not enough data yet. Try running the intelligence job first.',
        [],
        NOW
      );
      expect(result.pass).toBe(true);
    });
  });
});
