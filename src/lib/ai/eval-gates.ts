/**
 * Eval Gates for Nat responses.
 *
 * Every Nat response passes through these gates before being displayed.
 * Gates check: numerical accuracy, confidence calibration, context note compliance.
 */

import type { NatToolResult } from './nat-tools';

export interface EvalResult {
  pass: boolean;
  reason: string | null;
  gate: string | null;
}

/**
 * Extract all numbers from a string (integers and decimals).
 * Ignores dates, percentages signs, and common non-data numbers.
 */
export function extractNumbers(text: string): number[] {
  // Match standalone numbers (not part of dates like 2026-04-02)
  const matches = text.match(/(?<!\d[-/])\b\d+\.?\d*\b(?![-/]\d)/g) ?? [];
  return matches
    .map(Number)
    .filter((n) => !isNaN(n) && n !== 0 && n !== 1); // Filter trivial numbers
}

/**
 * Check if a number exists anywhere in the queried data (deep search).
 */
export function containsNumber(data: unknown, num: number): boolean {
  if (data === null || data === undefined) return false;

  if (typeof data === 'number') {
    return data === num || Math.round(data) === num || Math.abs(data - num) < 0.1;
  }

  if (typeof data === 'string') {
    const parsed = parseFloat(data.replace(/^"|"$/g, ''));
    if (!isNaN(parsed) && (parsed === num || Math.round(parsed) === num)) return true;
  }

  if (Array.isArray(data)) {
    return data.some((item) => containsNumber(item, num));
  }

  if (typeof data === 'object') {
    return Object.values(data as Record<string, unknown>).some((val) => containsNumber(val, num));
  }

  return false;
}

/**
 * Detect confident language that shouldn't be used with < 30 days of data.
 */
const CONFIDENT_PHRASES = [
  'consistently',
  'the data shows',
  'clearly',
  'always',
  'never fails',
  'without exception',
  'proven track record',
  'definitively',
];

export function containsConfidentLanguage(text: string): boolean {
  const lower = text.toLowerCase();
  return CONFIDENT_PHRASES.some((phrase) => lower.includes(phrase));
}

/**
 * Detect markdown formatting that shouldn't be in Nat responses.
 */
export function containsMarkdown(text: string): boolean {
  // Check for bold/italic markers
  if (/\*{1,3}[^*]+\*{1,3}/.test(text)) return true;
  // Check for headings
  if (/^#{1,6}\s+/m.test(text)) return true;
  // Check for code blocks
  if (/```/.test(text)) return true;
  return false;
}

/**
 * Detect em dashes.
 */
export function containsEmDash(text: string): boolean {
  return text.includes('\u2014') || text.includes('---');
}

/**
 * Get the oldest data point timestamp from queried data.
 * Returns days since the oldest data point.
 */
export function getDataAgeDays(toolResults: NatToolResult[], now: Date = new Date()): number {
  let oldest = now.getTime();

  for (const result of toolResults) {
    const data = result.data;
    if (!data) continue;

    const items = Array.isArray(data) ? data : [data];
    for (const item of items) {
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        // Check common timestamp fields
        for (const field of ['created_at', 'computed_at', 'queriedAt']) {
          const val = obj[field];
          if (typeof val === 'string') {
            const t = new Date(val).getTime();
            if (!isNaN(t) && t < oldest) oldest = t;
          }
        }
      }
    }
  }

  return Math.floor((now.getTime() - oldest) / (1000 * 60 * 60 * 24));
}

/**
 * Run all eval gates on a Nat response.
 */
export function evalNatResponse(
  response: string,
  toolResults: NatToolResult[],
  now: Date = new Date()
): EvalResult {
  // Gate 1: Markdown check
  if (containsMarkdown(response)) {
    return { pass: false, reason: 'Response contains markdown formatting', gate: 'markdown' };
  }

  // Gate 2: Em dash check
  if (containsEmDash(response)) {
    return { pass: false, reason: 'Response contains em dashes', gate: 'em_dash' };
  }

  // Gate 3: Numerical verification
  const numbers = extractNumbers(response);
  const allData = toolResults.map((r) => r.data);
  for (const num of numbers) {
    if (!allData.some((d) => containsNumber(d, num))) {
      return {
        pass: false,
        reason: `Number ${num} not found in queried data`,
        gate: 'numerical_verification',
      };
    }
  }

  // Gate 4: Confidence calibration
  const dataAge = getDataAgeDays(toolResults, now);
  if (dataAge < 30 && containsConfidentLanguage(response)) {
    return {
      pass: false,
      reason: 'Confident language used with less than 30 days of data',
      gate: 'confidence_calibration',
    };
  }

  return { pass: true, reason: null, gate: null };
}
