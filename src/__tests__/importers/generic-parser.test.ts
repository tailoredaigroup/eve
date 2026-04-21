import { describe, it, expect } from 'vitest';
import { parseGenericCsv } from '@/lib/importers/generic-parser';
import type { ColumnMapping } from '@/lib/importers/types';

describe('parseGenericCsv', () => {
  const csv = 'Col A,Col B,Col C,Col D,Col E\nJohn,Smith,john@test.com,843-555-0100,Bluffton\nJane,Doe,jane@test.com,,Beaufort';

  const mappings: ColumnMapping[] = [
    { csvHeader: 'Col A', contactField: 'first_name' },
    { csvHeader: 'Col B', contactField: 'last_name' },
    { csvHeader: 'Col C', contactField: 'email' },
    { csvHeader: 'Col D', contactField: 'phone' },
    { csvHeader: 'Col E', contactField: 'city' },
  ];

  it('parses with manual mappings', () => {
    const result = parseGenericCsv(csv, mappings);

    expect(result.totalRows).toBe(2);
    expect(result.successCount).toBe(2);
    expect(result.rows[0].data?.first_name).toBe('John');
    expect(result.rows[0].data?.city).toBe('Bluffton');
  });

  it('uses provided source', () => {
    const result = parseGenericCsv(csv, mappings, 'zillow');
    expect(result.source).toBe('zillow');
  });

  it('defaults source to manual', () => {
    const result = parseGenericCsv(csv, mappings);
    expect(result.source).toBe('manual');
  });

  it('skips unmapped columns', () => {
    const partialMappings: ColumnMapping[] = [
      { csvHeader: 'Col A', contactField: 'first_name' },
      { csvHeader: 'Col B', contactField: 'last_name' },
      { csvHeader: 'Col C', contactField: null }, // skipped
      { csvHeader: 'Col D', contactField: null }, // skipped
      { csvHeader: 'Col E', contactField: null }, // skipped
    ];

    const result = parseGenericCsv(csv, partialMappings);
    expect(result.rows[0].data?.email).toBeUndefined();
    expect(result.rows[0].data?.phone).toBeUndefined();
  });

  it('fails rows without first+last name mapping', () => {
    const badMappings: ColumnMapping[] = [
      { csvHeader: 'Col A', contactField: 'email' },
      { csvHeader: 'Col B', contactField: 'phone' },
      { csvHeader: 'Col C', contactField: null },
      { csvHeader: 'Col D', contactField: null },
      { csvHeader: 'Col E', contactField: null },
    ];

    const result = parseGenericCsv(csv, badMappings);
    expect(result.successCount).toBe(0);
    expect(result.errorCount).toBe(2);
  });

  it('parses numeric fields from string values', () => {
    const numCsv = 'A,B,C\nJohn,Smith,"$500,000"';
    const numMappings: ColumnMapping[] = [
      { csvHeader: 'A', contactField: 'first_name' },
      { csvHeader: 'B', contactField: 'last_name' },
      { csvHeader: 'C', contactField: 'property_value' },
    ];

    const result = parseGenericCsv(numCsv, numMappings);
    expect(result.rows[0].data?.property_value).toBe(500000);
  });

  it('normalizes phone numbers', () => {
    const result = parseGenericCsv(csv, mappings);
    expect(result.rows[0].data?.phone).toBe('8435550100');
  });

  it('handles empty phone gracefully', () => {
    const result = parseGenericCsv(csv, mappings);
    expect(result.rows[1].data?.phone).toBeUndefined();
  });
});
