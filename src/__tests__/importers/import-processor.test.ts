import { describe, it, expect } from 'vitest';
import { detectCsvFormat, parseCsv } from '@/lib/importers/import-processor';

describe('detectCsvFormat', () => {
  it('detects Fello format', () => {
    const csv = 'First Name,Last Name,Email,Home Value,Lead Score\nJohn,Smith,j@t.com,500000,70';
    const { format } = detectCsvFormat(csv);
    expect(format).toBe('fello');
  });

  it('detects open house format', () => {
    const csv = 'Guest Name,Email,Phone,Notes\nJohn Smith,j@t.com,555-1234,interested';
    const { format } = detectCsvFormat(csv);
    expect(format).toBe('open_house');
  });

  it('falls back to generic', () => {
    const csv = 'Column A,Column B,Column C\nval1,val2,val3';
    const { format } = detectCsvFormat(csv);
    expect(format).toBe('generic');
  });

  it('returns headers', () => {
    const csv = 'A,B,C\n1,2,3';
    const { headers } = detectCsvFormat(csv);
    expect(headers).toEqual(['A', 'B', 'C']);
  });
});

describe('parseCsv', () => {
  it('auto-detects and parses Fello CSV', () => {
    const csv = 'First Name,Last Name,Email,Home Value,Lead Score\nJohn,Smith,j@t.com,500000,70';
    const result = parseCsv(csv);

    expect(result.source).toBe('fello');
    expect(result.successCount).toBe(1);
    expect(result.rows[0].data?.first_name).toBe('John');
  });

  it('parses with explicit source override', () => {
    const csv = 'First Name,Last Name,Email,Phone\nJohn,Smith,j@t.com,555-1234';
    const result = parseCsv(csv, { source: 'open_house' });

    expect(result.source).toBe('open_house');
  });

  it('uses custom mappings for generic format', () => {
    const csv = 'A,B\nJohn,Smith';
    const result = parseCsv(csv, {
      mappings: [
        { csvHeader: 'A', contactField: 'first_name' },
        { csvHeader: 'B', contactField: 'last_name' },
      ],
    });

    expect(result.successCount).toBe(1);
    expect(result.rows[0].data?.first_name).toBe('John');
  });

  it('returns empty for generic without mappings', () => {
    const csv = 'Random A,Random B\nval1,val2';
    const result = parseCsv(csv);

    // Can't parse without mappings
    expect(result.totalRows).toBe(0);
  });
});
