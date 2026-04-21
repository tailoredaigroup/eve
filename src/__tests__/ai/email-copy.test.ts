import { describe, it, expect } from 'vitest';

/**
 * Email Copy Parser Tests
 */

function parseEmailCopy(content: string, tone: string) {
  const subjectMatch = content.match(/SUBJECT:\s*(.+)/i);
  const previewMatch = content.match(/PREVIEW:\s*(.+)/i);
  const htmlMatch = content.match(/HTML:\s*\n([\s\S]*?)(?=TEXT:|$)/i);
  const textMatch = content.match(/TEXT:\s*\n([\s\S]*)/i);

  return {
    subjectLine: subjectMatch?.[1]?.trim() ?? 'Your Lowcountry Real Estate Update',
    previewText: previewMatch?.[1]?.trim() ?? 'See what\'s happening in your market',
    bodyHtml: htmlMatch?.[1]?.trim() ?? content,
    bodyText: textMatch?.[1]?.trim() ?? content.replace(/<[^>]*>/g, ''),
    tone,
    aiGenerated: true as const,
  };
}

describe('parseEmailCopy', () => {
  it('parses well-formatted email', () => {
    const content = `SUBJECT: Your Bluffton Home Equity Has Never Been Higher
PREVIEW: See what your neighbors are getting for their homes
HTML:
<p>Dear {{first_name}},</p>
<p>The {{community}} market is hot right now.</p>
TEXT:
Dear {{first_name}},

The {{community}} market is hot right now.`;

    const result = parseEmailCopy(content, 'professional');
    expect(result.subjectLine).toBe('Your Bluffton Home Equity Has Never Been Higher');
    expect(result.previewText).toContain('neighbors');
    expect(result.bodyHtml).toContain('{{first_name}}');
    expect(result.bodyText).toContain('{{first_name}}');
    expect(result.tone).toBe('professional');
    expect(result.aiGenerated).toBe(true);
  });

  it('uses defaults for missing sections', () => {
    const content = 'Just some random text without sections.';
    const result = parseEmailCopy(content, 'friendly');

    expect(result.subjectLine).toBe('Your Lowcountry Real Estate Update');
    expect(result.bodyHtml).toBe(content);
  });

  it('parses subject only', () => {
    const content = 'SUBJECT: Time to Make Your Move\nSome body content here.';
    const result = parseEmailCopy(content, 'urgent');

    expect(result.subjectLine).toBe('Time to Make Your Move');
  });

  it('strips HTML for text version when no TEXT section', () => {
    const content = 'SUBJECT: Test\nPREVIEW: Preview\nHTML:\n<p>Hello <strong>world</strong></p>';
    const result = parseEmailCopy(content, 'professional');
    expect(result.bodyText).not.toContain('<p>');
    expect(result.bodyText).not.toContain('<strong>');
  });

  it('preserves merge fields', () => {
    const content = 'SUBJECT: Hi {{first_name}}\nPREVIEW: Your {{community}} update\nHTML:\n<p>Hi {{first_name}} in {{community}}</p>\nTEXT:\nHi {{first_name}} in {{community}}';
    const result = parseEmailCopy(content, 'friendly');
    expect(result.bodyHtml).toContain('{{first_name}}');
    expect(result.bodyHtml).toContain('{{community}}');
  });
});

describe('Email tone options', () => {
  it('accepts professional tone', () => {
    const result = parseEmailCopy('SUBJECT: Test', 'professional');
    expect(result.tone).toBe('professional');
  });

  it('accepts friendly tone', () => {
    const result = parseEmailCopy('SUBJECT: Test', 'friendly');
    expect(result.tone).toBe('friendly');
  });

  it('accepts urgent tone', () => {
    const result = parseEmailCopy('SUBJECT: Test', 'urgent');
    expect(result.tone).toBe('urgent');
  });
});
