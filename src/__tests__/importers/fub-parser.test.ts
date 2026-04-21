import { describe, it, expect } from 'vitest';
import { parseFubCsv, isFubExport, buildFubMapping } from '@/lib/importers/fub-parser';

const FUB_CSV = `First Name,Last Name,Stage,Lead Source,Assigned To,Tags,Email 1,Phone 1,Address 1 - Street,Address 1 - City,Address 1 - State,Address 1 - Zip,Property Address,Property City,Property State,Property Postal Code,Property Price,Community,ID,Notes,Birthday,Date Added,Is Contacted,Deal Stage,Deal Price,Deal Close Date
Maria,Testman,New Lead,Facebook,Sarah Agent,"buyer;hot",maria@example.com,843-555-0100,"123 Palmetto Blvd",Bluffton,SC,29910,,,,,Palmetto Bluff,99001,"Looking for 4BR near golf course",1985-03-15,2024-01-15,Yes,Under Contract,"$850,000",2024-06-30
John,Smith,Past Client,Zillow,Mike Agent,"seller",john@test.com,843-555-0200,,,,,"456 Oak Lane",Beaufort,SC,29902,"$625,000",Habersham,99002,,,,Closed Won,"$600,000",2024-03-15
,NoFirst,,,,,,,,,,,,,,,,,,,,,,,,`;

describe('isFubExport', () => {
  it('detects FUB headers', () => {
    const headers = ['First Name', 'Last Name', 'Date Added', 'Assigned To', 'Email 1', 'Phone 1', 'Stage'];
    expect(isFubExport(headers)).toBe(true);
  });

  it('rejects non-FUB headers', () => {
    const headers = ['Column A', 'Column B', 'Random Data'];
    expect(isFubExport(headers)).toBe(false);
  });

  it('rejects Fello headers', () => {
    const headers = ['Contact First Name', 'Contact Last Name', 'System Source', 'Record Status', 'Lead Score'];
    expect(isFubExport(headers)).toBe(false);
  });

  it('detects case-insensitively', () => {
    const headers = ['first name', 'DATE ADDED', 'assigned to', 'Email 1'];
    expect(isFubExport(headers)).toBe(true);
  });
});

describe('buildFubMapping', () => {
  it('maps known FUB columns correctly', () => {
    const headers = ['First Name', 'Last Name', 'Email 1', 'Phone 1', 'Stage', 'Lead Source'];
    const mappings = buildFubMapping(headers);

    expect(mappings[0]).toEqual({ csvHeader: 'First Name', contactField: 'first_name' });
    expect(mappings[1]).toEqual({ csvHeader: 'Last Name', contactField: 'last_name' });
    expect(mappings[2]).toEqual({ csvHeader: 'Email 1', contactField: 'email' });
    expect(mappings[3]).toEqual({ csvHeader: 'Phone 1', contactField: 'phone' });
    expect(mappings[4]).toEqual({ csvHeader: 'Stage', contactField: 'lead_stage' });
    expect(mappings[5]).toEqual({ csvHeader: 'Lead Source', contactField: 'source' });
  });

  it('maps address fields', () => {
    const headers = ['Address 1 - Street', 'Address 1 - City', 'Address 1 - State', 'Address 1 - Zip'];
    const mappings = buildFubMapping(headers);

    expect(mappings[0].contactField).toBe('street_address');
    expect(mappings[1].contactField).toBe('city');
    expect(mappings[2].contactField).toBe('state');
    expect(mappings[3].contactField).toBe('zip');
  });

  it('skips activity/metadata columns', () => {
    const headers = ['Date Added', 'Is Contacted', 'Property Beds', 'Property Baths'];
    const mappings = buildFubMapping(headers);
    expect(mappings.every((m) => m.contactField === null)).toBe(true);
  });

  it('returns null for unknown columns', () => {
    const mappings = buildFubMapping(['Unknown Column']);
    expect(mappings[0].contactField).toBeNull();
  });
});

describe('parseFubCsv', () => {
  it('parses full FUB CSV export', () => {
    const result = parseFubCsv(FUB_CSV);

    expect(result.source).toBe('fub');
    expect(result.totalRows).toBe(3);
    expect(result.successCount).toBe(2);
    expect(result.errorCount).toBe(1); // row with no first name
  });

  it('parses first row correctly (Address 1 present)', () => {
    const result = parseFubCsv(FUB_CSV);
    const maria = result.rows[0].data;

    expect(maria?.first_name).toBe('Maria');
    expect(maria?.last_name).toBe('Testman');
    expect(maria?.email).toBe('maria@example.com');
    expect(maria?.phone).toBe('8435550100');
    expect(maria?.street_address).toBe('123 Palmetto Blvd');
    expect(maria?.city).toBe('Bluffton');
    expect(maria?.state).toBe('SC');
    expect(maria?.zip).toBe('29910');
    expect(maria?.community).toBe('Palmetto Bluff');
    expect(maria?.fub_contact_id).toBe('99001');
    expect(maria?.assigned_agent_name).toBe('Sarah Agent');
    expect(maria?.source).toBe('Facebook');
    expect(maria?.lead_stage).toBe('new');
    expect(maria?.notes).toBe('Looking for 4BR near golf course');
    expect(maria?.birthday).toBe('1985-03-15');
    expect(maria?.source_detail).toBe('fub_csv_import');
  });

  it('falls back to property address when Address 1 is empty', () => {
    const result = parseFubCsv(FUB_CSV);
    const john = result.rows[1].data;

    // John has no Address 1 but has Property Address
    expect(john?.street_address).toBe('456 Oak Lane');
    expect(john?.city).toBe('Beaufort');
    expect(john?.state).toBe('SC');
    expect(john?.zip).toBe('29902');
  });

  it('parses deal fields', () => {
    const result = parseFubCsv(FUB_CSV);
    const maria = result.rows[0].data;

    expect(maria?.deal_stage).toBe('Under Contract');
    expect(maria?.deal_price).toBe(850000);
    expect(maria?.deal_close_date).toBe('2024-06-30');
  });

  it('parses property price', () => {
    const result = parseFubCsv(FUB_CSV);
    const john = result.rows[1].data;
    expect(john?.property_value).toBe(625000);
  });

  it('normalizes FUB lead stages', () => {
    const csv = 'First Name,Last Name,Stage\nA,B,New Lead\nC,D,Past Client\nE,F,Trash';
    const result = parseFubCsv(csv);

    expect(result.rows[0].data?.lead_stage).toBe('new');
    expect(result.rows[1].data?.lead_stage).toBe('nurture');
    expect(result.rows[2].data?.lead_stage).toBe('lost');
  });

  it('parses tags from comma-separated string', () => {
    const result = parseFubCsv(FUB_CSV);
    expect(result.rows[0].data?.tags).toEqual(['buyer', 'hot']);
  });

  it('fails rows missing first+last name', () => {
    const result = parseFubCsv(FUB_CSV);
    const lastRow = result.rows[2];
    expect(lastRow.success).toBe(false);
    expect(lastRow.error).toContain('name');
  });

  it('auto-maps 15+ columns from a FUB export', () => {
    const result = parseFubCsv(FUB_CSV);
    const mapped = result.detectedMapping.filter((m) => m.contactField !== null);
    expect(mapped.length).toBeGreaterThanOrEqual(15);
  });
});

describe('FUB with quoted headers', () => {
  it('handles quoted column headers from FUB exports', () => {
    // CSV parser already strips quotes, but verify end-to-end
    const csv = '"First Name","Last Name","Email 1","Phone 1","Stage","Lead Source","Assigned To","Date Added"\nJohn,Smith,john@test.com,555-0100,New Lead,Website,Agent One,2024-01-01';
    const result = parseFubCsv(csv);

    expect(result.successCount).toBe(1);
    expect(result.rows[0].data?.first_name).toBe('John');
    expect(result.rows[0].data?.email).toBe('john@test.com');
    expect(result.rows[0].data?.source).toBe('Website');
  });
});
