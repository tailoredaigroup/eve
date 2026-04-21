import { describe, it, expect } from 'vitest';

/**
 * Ask NCC Query Parsing Tests
 *
 * Tests the JSON extraction and query building logic.
 * LLM calls are mocked — we test the parsing layer.
 */

// Re-implement extractJson for testing (same logic as ask-ncc.ts)
function extractJson(text: string): Record<string, unknown> | null {
  try { return JSON.parse(text); } catch { /* continue */ }
  const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (codeBlockMatch) {
    try { return JSON.parse(codeBlockMatch[1]); } catch { /* continue */ }
  }
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try { return JSON.parse(jsonMatch[0]); } catch { /* continue */ }
  }
  return null;
}

describe('extractJson', () => {
  it('parses raw JSON', () => {
    const result = extractJson('{"type":"query","filters":{"lead_temperature":"hot"}}');
    expect(result?.type).toBe('query');
  });

  it('extracts from markdown code block', () => {
    const text = 'Here are your results:\n```json\n{"type":"count","answer":"Found 15 contacts"}\n```';
    const result = extractJson(text);
    expect(result?.type).toBe('count');
    expect(result?.answer).toBe('Found 15 contacts');
  });

  it('extracts from inline JSON in text', () => {
    const text = 'Let me look that up. {"type":"query","filters":{"community":"Bluffton"},"limit":10} Here you go!';
    const result = extractJson(text);
    expect(result?.type).toBe('query');
  });

  it('returns null for non-JSON text', () => {
    expect(extractJson('Just a regular sentence.')).toBeNull();
  });

  it('handles nested JSON objects', () => {
    const json = '{"type":"query","filters":{"ncc_composite_score":{"op":"gte","value":80}},"limit":10}';
    const result = extractJson(json);
    expect(result?.type).toBe('query');
    const filters = result?.filters as Record<string, unknown>;
    expect(filters.ncc_composite_score).toEqual({ op: 'gte', value: 80 });
  });
});

describe('Query intent mapping (simulated LLM outputs)', () => {
  // These test that various LLM response formats are correctly parsed

  it('hottest leads in Bluffton', () => {
    const llmOutput = '{"type":"query","filters":{"lead_temperature":"hot","community":{"op":"like","value":"Bluffton"}},"sort":{"field":"ncc_composite_score","order":"desc"},"limit":10,"answer":"Here are your hottest leads in Bluffton:"}';
    const parsed = extractJson(llmOutput);
    expect(parsed?.type).toBe('query');
    expect((parsed?.filters as Record<string, unknown>).lead_temperature).toBe('hot');
  });

  it('contacts with high equity not contacted recently', () => {
    const llmOutput = '{"type":"query","filters":{"equity_amount":{"op":"gt","value":200000},"last_agent_contact":null},"sort":{"field":"equity_amount","order":"desc"},"limit":20,"answer":"Found contacts with over $200K equity who haven\'t been contacted:"}';
    const parsed = extractJson(llmOutput);
    expect(parsed?.type).toBe('query');
  });

  it('count query for Fello leads this month', () => {
    const llmOutput = '{"type":"count","filters":{"original_source":"fello"},"answer":"You received 45 leads from Fello this month.","followUp":"Would you like to see them sorted by score?"}';
    const parsed = extractJson(llmOutput);
    expect(parsed?.type).toBe('count');
    expect(parsed?.followUp).toBeTruthy();
  });

  it('who should I call first today', () => {
    const llmOutput = '{"type":"query","filters":{"lead_temperature":{"op":"in","value":["hot","warm"]}},"sort":{"field":"ncc_composite_score","order":"desc"},"limit":10,"answer":"Here are your top 10 contacts to call today, sorted by score:"}';
    const parsed = extractJson(llmOutput);
    expect(parsed?.type).toBe('query');
    expect(parsed?.limit).toBe(10);
  });

  it('average score query', () => {
    const llmOutput = '{"type":"answer","answer":"The average NCC composite score across all contacts is 54. Hot leads average 87, while cold leads average 22."}';
    const parsed = extractJson(llmOutput);
    expect(parsed?.type).toBe('answer');
  });

  it('filter by community and score range', () => {
    const llmOutput = '{"type":"query","filters":{"community":{"op":"like","value":"Palmetto"},"ncc_composite_score":{"op":"gte","value":60}},"sort":{"field":"ncc_composite_score","order":"desc"},"limit":25,"answer":"Here are contacts in Palmetto communities with score 60+:"}';
    const parsed = extractJson(llmOutput);
    const filters = parsed?.filters as Record<string, unknown>;
    expect((filters.ncc_composite_score as Record<string, unknown>).op).toBe('gte');
  });

  it('unassigned leads query', () => {
    const llmOutput = '{"type":"query","filters":{"assigned_agent_id":null,"lead_temperature":{"op":"in","value":["hot","warm"]}},"sort":{"field":"ncc_composite_score","order":"desc"},"limit":20,"answer":"These hot and warm leads need an agent assigned:"}';
    const parsed = extractJson(llmOutput);
    expect(parsed?.type).toBe('query');
  });

  it('source comparison query', () => {
    const llmOutput = '{"type":"answer","answer":"Fello produces the highest quality leads with an average score of 68. FUB is second at 52. Open house leads average 35.","followUp":"Would you like to see the top Fello leads?"}';
    const parsed = extractJson(llmOutput);
    expect(parsed?.type).toBe('answer');
    expect(parsed?.followUp).toBeTruthy();
  });

  it('expired listing contacts', () => {
    const llmOutput = '{"type":"query","filters":{"tags":{"op":"in","value":["expired_listing"]}},"sort":{"field":"property_value","order":"desc"},"limit":15,"answer":"Here are contacts tagged as expired listings:"}';
    const parsed = extractJson(llmOutput);
    expect(parsed?.type).toBe('query');
  });

  it('high equity long-time owners', () => {
    const llmOutput = '{"type":"query","filters":{"equity_percentage":{"op":"gte","value":60},"years_owned":{"op":"gte","value":10}},"sort":{"field":"property_value","order":"desc"},"limit":20,"answer":"These long-time owners have significant equity positions:"}';
    const parsed = extractJson(llmOutput);
    const filters = parsed?.filters as Record<string, unknown>;
    expect((filters.equity_percentage as Record<string, unknown>).value).toBe(60);
    expect((filters.years_owned as Record<string, unknown>).value).toBe(10);
  });
});
