import { describe, it, expect } from 'vitest';

/**
 * Call Script Parser Tests
 *
 * Tests the parsing of LLM-generated call scripts into structured sections.
 */

// Re-implement parseCallScript for testing
function parseCallScript(content: string) {
  const sections = content.split('---').map((s) => s.trim()).filter(Boolean);

  let opening = '';
  let discovery = '';
  let valueProposition = '';
  let close = '';

  for (const section of sections) {
    const lower = section.toLowerCase();
    if (lower.includes('opening') || lower.includes('hook') || sections.indexOf(section) === 0) {
      opening = opening || section.replace(/^\*?\*?opening\*?\*?:?\s*/i, '').replace(/^\*?\*?hook\*?\*?:?\s*/i, '');
    } else if (lower.includes('discovery') || lower.includes('question')) {
      discovery = section.replace(/^\*?\*?discovery\*?\*?:?\s*/i, '').replace(/^\*?\*?questions?\*?\*?:?\s*/i, '');
    } else if (lower.includes('value') || lower.includes('proposition')) {
      valueProposition = section.replace(/^\*?\*?value proposition\*?\*?:?\s*/i, '');
    } else if (lower.includes('close') || lower.includes('next step')) {
      close = section.replace(/^\*?\*?close?\*?\*?:?\s*/i, '').replace(/^\*?\*?next steps?\*?\*?:?\s*/i, '');
    }
  }

  if (!opening && sections.length >= 4) {
    opening = sections[0];
    discovery = sections[1];
    valueProposition = sections[2];
    close = sections[3];
  } else if (!opening) {
    opening = content;
  }

  return { opening, discovery, valueProposition, close, fullScript: content, aiGenerated: true as const };
}

describe('parseCallScript', () => {
  it('parses labeled sections', () => {
    const script = `**Opening**: Hi Sample, this is Alex from Sample Realty...
---
**Discovery Questions**:
1. Have you been thinking about your next move?
2. Are you aware of your current home value?
---
**Value Proposition**: With $400K in equity and the Lowcountry market...
---
**Close**: I'd love to set up a 15-minute call this week...`;

    const result = parseCallScript(script);
    expect(result.opening).toContain('Sample');
    expect(result.discovery).toContain('next move');
    expect(result.valueProposition).toContain('equity');
    expect(result.close).toContain('15-minute');
  });

  it('parses unlabeled sections with keyword hints', () => {
    const script = `Opening hook: Hello Sample, calling about your Palmetto Bluff property...
---
Discovery questions: What are your plans for the next year?
---
Value proposition: Your equity position is strong at $400K.
---
Close and next steps: Can we schedule a quick walkthrough next Tuesday?`;

    const result = parseCallScript(script);
    expect(result.opening).toContain('Palmetto Bluff');
    expect(result.discovery).toContain('plans');
    expect(result.valueProposition).toContain('equity');
    expect(result.close).toContain('Tuesday');
  });

  it('handles single block (no separators)', () => {
    const script = 'Hi Sample, this is a simple call script about your property.';
    const result = parseCallScript(script);
    expect(result.opening).toContain('Sample');
    expect(result.fullScript).toBe(script);
  });

  it('preserves full script', () => {
    const script = 'Section 1\n---\nSection 2\n---\nSection 3\n---\nSection 4';
    const result = parseCallScript(script);
    expect(result.fullScript).toBe(script);
  });

  it('always sets aiGenerated to true', () => {
    const result = parseCallScript('test');
    expect(result.aiGenerated).toBe(true);
  });
});
