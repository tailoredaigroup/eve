import { describe, it, expect } from 'vitest';
import {
  parseOpenHouseCsv,
  isOpenHouseExport,
  buildOpenHouseMapping,
} from '@/lib/importers/open-house-parser';

const OPEN_HOUSE_CSV = `Guest Name,Email,Phone,Address,Notes
Maria Testman,maria@example.com,843-555-0100,123 Main St,Interested in 3BR
John Smith,john@test.com,843-555-0200,,Referred by agent
Jane Doe,,843-555-0300,456 Oak Ln,
No Contact,,,789 Elm St,No email or phone`;

describe('isOpenHouseExport', () => {
  it('detects open house format (name + email, no property fields)', () => {
    const headers = ['Guest Name', 'Email', 'Phone', 'Notes'];
    expect(isOpenHouseExport(headers)).toBe(true);
  });

  it('detects with first/last name columns', () => {
    const headers = ['First Name', 'Last Name', 'Cell Phone', 'Address'];
    expect(isOpenHouseExport(headers)).toBe(true);
  });

  it('rejects if it has property fields (thats Fello)', () => {
    const headers = ['Name', 'Email', 'Home Value', 'Equity'];
    expect(isOpenHouseExport(headers)).toBe(false);
  });

  it('rejects if no name field', () => {
    const headers = ['Email', 'Phone', 'Notes'];
    expect(isOpenHouseExport(headers)).toBe(false);
  });
});

describe('buildOpenHouseMapping', () => {
  it('maps common open house columns', () => {
    const headers = ['Guest Name', 'Email', 'Phone', 'Address'];
    const mappings = buildOpenHouseMapping(headers);

    expect(mappings[0].contactField).toBe('_full_name');
    expect(mappings[1].contactField).toBe('email');
    expect(mappings[2].contactField).toBe('phone');
    expect(mappings[3].contactField).toBe('street_address');
  });
});

describe('parseOpenHouseCsv', () => {
  it('parses open house CSV', () => {
    const result = parseOpenHouseCsv(OPEN_HOUSE_CSV);

    expect(result.source).toBe('open_house');
    expect(result.totalRows).toBe(4);
    expect(result.successCount).toBe(3); // 3 have name + (email or phone)
    expect(result.errorCount).toBe(1); // "No Contact" has neither email nor phone
  });

  it('splits full name into first and last', () => {
    const result = parseOpenHouseCsv(OPEN_HOUSE_CSV);
    const row = result.rows[0];

    expect(row.data?.first_name).toBe('Maria');
    expect(row.data?.last_name).toBe('Testman');
  });

  it('parses email and phone', () => {
    const result = parseOpenHouseCsv(OPEN_HOUSE_CSV);
    expect(result.rows[0].data?.email).toBe('maria@example.com');
    expect(result.rows[0].data?.phone).toBe('8435550100');
  });

  it('parses address if present', () => {
    const result = parseOpenHouseCsv(OPEN_HOUSE_CSV);
    expect(result.rows[0].data?.street_address).toBe('123 Main St');
  });

  it('succeeds with phone only (no email)', () => {
    const result = parseOpenHouseCsv(OPEN_HOUSE_CSV);
    const row = result.rows[2]; // Jane Doe has phone but no email
    expect(row.success).toBe(true);
    expect(row.data?.phone).toBe('8435550300');
    expect(row.data?.email).toBeUndefined();
  });

  it('fails when neither email nor phone provided', () => {
    const result = parseOpenHouseCsv(OPEN_HOUSE_CSV);
    const row = result.rows[3]; // No Contact
    expect(row.success).toBe(false);
    expect(row.error).toContain('email or phone');
  });

  it('sets source_detail to open_house_sign_in', () => {
    const result = parseOpenHouseCsv(OPEN_HOUSE_CSV);
    expect(result.rows[0].data?.source_detail).toBe('open_house_sign_in');
  });

  it('defaults state to SC', () => {
    const result = parseOpenHouseCsv(OPEN_HOUSE_CSV);
    expect(result.rows[0].data?.state).toBe('SC');
  });
});

describe('open house with first/last name columns', () => {
  it('uses separate first/last name columns', () => {
    const csv = 'First Name,Last Name,Email,Cell Phone\nMaria,Testman,maria@test.com,843-555-0100';
    const result = parseOpenHouseCsv(csv);

    expect(result.rows[0].data?.first_name).toBe('Maria');
    expect(result.rows[0].data?.last_name).toBe('Testman');
  });
});
