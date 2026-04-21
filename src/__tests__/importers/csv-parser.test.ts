import { describe, it, expect } from 'vitest';
import { parseCsvText, validateCsvFile } from '@/lib/importers/csv-parser';

describe('parseCsvText', () => {
  it('parses basic CSV', () => {
    const csv = 'First Name,Last Name,Email\nJohn,Smith,john@example.com\nJane,Doe,jane@example.com';
    const result = parseCsvText(csv);

    expect(result.headers).toEqual(['First Name', 'Last Name', 'Email']);
    expect(result.totalRows).toBe(2);
    expect(result.rows[0]).toEqual({
      'First Name': 'John',
      'Last Name': 'Smith',
      'Email': 'john@example.com',
    });
  });

  it('handles quoted fields with commas', () => {
    const csv = 'Name,Address\nJohn Smith,"123 Main St, Apt 4"';
    const result = parseCsvText(csv);

    expect(result.rows[0]['Address']).toBe('123 Main St, Apt 4');
  });

  it('handles escaped quotes', () => {
    const csv = 'Name,Nickname\nJohn,"""Johnny"""';
    const result = parseCsvText(csv);

    expect(result.rows[0]['Nickname']).toBe('"Johnny"');
  });

  it('handles CRLF line endings', () => {
    const csv = 'A,B\r\n1,2\r\n3,4';
    const result = parseCsvText(csv);

    expect(result.totalRows).toBe(2);
  });

  it('handles CR-only line endings', () => {
    const csv = 'A,B\r1,2\r3,4';
    const result = parseCsvText(csv);

    expect(result.totalRows).toBe(2);
  });

  it('skips empty lines', () => {
    const csv = 'A,B\n1,2\n\n3,4\n\n';
    const result = parseCsvText(csv);

    expect(result.totalRows).toBe(2);
  });

  it('trims whitespace from headers and values', () => {
    const csv = ' Name , Email \n John , john@test.com ';
    const result = parseCsvText(csv);

    expect(result.headers).toEqual(['Name', 'Email']);
    expect(result.rows[0]['Name']).toBe('John');
    expect(result.rows[0]['Email']).toBe('john@test.com');
  });

  it('returns empty result for empty string', () => {
    const result = parseCsvText('');
    expect(result.headers).toEqual([]);
    expect(result.totalRows).toBe(0);
  });

  it('handles header-only CSV', () => {
    const result = parseCsvText('Name,Email,Phone');
    expect(result.headers).toEqual(['Name', 'Email', 'Phone']);
    expect(result.totalRows).toBe(0);
  });

  it('handles missing trailing values', () => {
    const csv = 'A,B,C\n1,2';
    const result = parseCsvText(csv);

    expect(result.rows[0]['A']).toBe('1');
    expect(result.rows[0]['B']).toBe('2');
    expect(result.rows[0]['C']).toBe('');
  });
});

describe('validateCsvFile', () => {
  it('accepts valid CSV file', () => {
    const result = validateCsvFile('contacts.csv', 1024);
    expect(result.valid).toBe(true);
  });

  it('rejects non-CSV files', () => {
    expect(validateCsvFile('data.xlsx', 1024).valid).toBe(false);
    expect(validateCsvFile('data.xlsx', 1024).error).toContain('.csv');
  });

  it('rejects .txt files', () => {
    expect(validateCsvFile('data.txt', 1024).valid).toBe(false);
  });

  it('rejects files over max size', () => {
    const result = validateCsvFile('big.csv', 11 * 1024 * 1024);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('10MB');
  });

  it('rejects empty files', () => {
    const result = validateCsvFile('empty.csv', 0);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('empty');
  });

  it('accepts file at exactly max size', () => {
    const result = validateCsvFile('exact.csv', 10 * 1024 * 1024);
    expect(result.valid).toBe(true);
  });

  it('respects custom max size', () => {
    const result = validateCsvFile('small.csv', 6 * 1024 * 1024, 5);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('5MB');
  });

  it('is case-insensitive on extension', () => {
    expect(validateCsvFile('DATA.CSV', 1024).valid).toBe(true);
    expect(validateCsvFile('data.Csv', 1024).valid).toBe(true);
  });
});
