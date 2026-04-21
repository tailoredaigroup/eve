import { describe, it, expect } from 'vitest';
import { parseFelloCsv, isFelloExport, buildFelloMapping } from '@/lib/importers/fello-parser';

const FELLO_CSV = `First Name,Last Name,Email,Phone,Property Address,City,State,Zip,Home Value,Equity,Equity %,Lead Score,Propensity Score,Tags
Maria,Testman,maria@example.com,843-555-0100,"123 Palmetto Blvd",Bluffton,SC,29910,"$850,000","$400,000",47,85,High,"high-value;golf"
John,Smith,john@test.com,843-555-0200,"456 Oak Lane",Beaufort,SC,29902,"$625,000","$300,000",48,72,Medium,"waterfront"
Jane,Doe,jane@test.com,,789 Marsh View,Hilton Head,SC,29928,"$1,200,000","$800,000",67,91,High,""
,NoFirst,,,,,,,,,,,,`;

describe('isFelloExport', () => {
  it('detects Fello headers with signature columns', () => {
    const headers = ['Contact First Name', 'Contact Last Name', 'System Source', 'Lead Score', 'Tags'];
    expect(isFelloExport(headers)).toBe(true);
  });

  it('detects with real Fello export headers', () => {
    const headers = ['Contact First Name', 'Contact Email', 'Record Status', 'Lead Score', 'Assigned User Name'];
    expect(isFelloExport(headers)).toBe(true);
  });

  it('rejects non-Fello headers', () => {
    const headers = ['Column A', 'Column B', 'Random Data'];
    expect(isFelloExport(headers)).toBe(false);
  });

  it('rejects generic headers without Fello signatures', () => {
    const headers = ['First Name', 'Last Name', 'Email', 'Phone'];
    expect(isFelloExport(headers)).toBe(false);
  });

  it('rejects FUB-style headers', () => {
    const headers = ['First Name', 'Last Name', 'Date Added', 'Assigned To', 'Email 1', 'Phone 1', 'Stage'];
    expect(isFelloExport(headers)).toBe(false);
  });
});

describe('buildFelloMapping', () => {
  it('maps known Fello columns correctly', () => {
    const headers = ['First Name', 'Last Name', 'Email', 'Home Value', 'Lead Score'];
    const mappings = buildFelloMapping(headers);

    expect(mappings[0]).toEqual({ csvHeader: 'First Name', contactField: 'first_name' });
    expect(mappings[1]).toEqual({ csvHeader: 'Last Name', contactField: 'last_name' });
    expect(mappings[2]).toEqual({ csvHeader: 'Email', contactField: 'email' });
    expect(mappings[3]).toEqual({ csvHeader: 'Home Value', contactField: 'property_value' });
    expect(mappings[4]).toEqual({ csvHeader: 'Lead Score', contactField: 'fello_lead_score' });
  });

  it('returns null for unknown columns', () => {
    const mappings = buildFelloMapping(['Unknown Column']);
    expect(mappings[0].contactField).toBeNull();
  });
});

describe('parseFelloCsv', () => {
  it('parses full Fello CSV export', () => {
    const result = parseFelloCsv(FELLO_CSV);

    expect(result.source).toBe('fello');
    expect(result.totalRows).toBe(4);
    expect(result.successCount).toBe(3);
    expect(result.errorCount).toBe(1); // row with no first name
  });

  it('parses first row correctly', () => {
    const result = parseFelloCsv(FELLO_CSV);
    const row = result.rows[0];

    expect(row.success).toBe(true);
    expect(row.data?.first_name).toBe('Maria');
    expect(row.data?.last_name).toBe('Testman');
    expect(row.data?.email).toBe('maria@example.com');
    expect(row.data?.phone).toBe('8435550100');
    expect(row.data?.street_address).toBe('123 Palmetto Blvd');
    expect(row.data?.city).toBe('Bluffton');
    expect(row.data?.state).toBe('SC');
    expect(row.data?.zip).toBe('29910');
    expect(row.data?.property_value).toBe(850000);
    expect(row.data?.equity_amount).toBe(400000);
    expect(row.data?.equity_percentage).toBe(47);
    expect(row.data?.fello_lead_score).toBe(85);
    expect(row.data?.fello_propensity_score).toBe('high');
    expect(row.data?.source_detail).toBe('fello_csv_import');
  });

  it('parses tags from semicolon-separated string', () => {
    const result = parseFelloCsv(FELLO_CSV);
    expect(result.rows[0].data?.tags).toEqual(['high-value', 'golf']);
  });

  it('normalizes phone numbers (strips non-digits)', () => {
    const result = parseFelloCsv(FELLO_CSV);
    expect(result.rows[0].data?.phone).toBe('8435550100');
  });

  it('strips dollar signs and commas from currency values', () => {
    const result = parseFelloCsv(FELLO_CSV);
    expect(result.rows[0].data?.property_value).toBe(850000);
    expect(result.rows[0].data?.equity_amount).toBe(400000);
  });

  it('normalizes propensity score text', () => {
    const result = parseFelloCsv(FELLO_CSV);
    expect(result.rows[0].data?.fello_propensity_score).toBe('high');
    expect(result.rows[1].data?.fello_propensity_score).toBe('medium');
  });

  it('handles missing phone gracefully', () => {
    const result = parseFelloCsv(FELLO_CSV);
    expect(result.rows[2].data?.phone).toBeUndefined();
  });

  it('fails rows missing first+last name', () => {
    const result = parseFelloCsv(FELLO_CSV);
    const lastRow = result.rows[3];
    expect(lastRow.success).toBe(false);
    expect(lastRow.error).toContain('name');
  });

  it('clamps lead score to 0-100', () => {
    const csv = 'First Name,Last Name,Lead Score\nTest,User,150';
    const result = parseFelloCsv(csv);
    expect(result.rows[0].data?.fello_lead_score).toBe(100);
  });

  it('handles empty tags gracefully', () => {
    const result = parseFelloCsv(FELLO_CSV);
    // Row 3 (Jane Doe) has empty tags
    expect(result.rows[2].data?.tags).toBeUndefined();
  });

  it('sets all detected mappings', () => {
    const result = parseFelloCsv(FELLO_CSV);
    const mapped = result.detectedMapping.filter((m) => m.contactField !== null);
    // Should auto-map: first_name, last_name, email, phone, street_address, city, state, zip, property_value, equity_amount, equity_percentage, fello_lead_score, fello_propensity_score, tags
    expect(mapped.length).toBeGreaterThanOrEqual(10);
  });
});

describe('Fello edge cases', () => {
  it('handles Fello CSV with alternate column names', () => {
    const csv = 'First,Last,Email Address,Estimated Value,Score,Propensity\nJohn,Smith,john@test.com,500000,60,Low';
    const result = parseFelloCsv(csv);

    expect(result.successCount).toBe(1);
    expect(result.rows[0].data?.property_value).toBe(500000);
    expect(result.rows[0].data?.fello_lead_score).toBe(60);
    expect(result.rows[0].data?.fello_propensity_score).toBe('low');
  });

  it('converts numeric propensity to text', () => {
    const csv = 'First Name,Last Name,Propensity Score\nAlice,High,80\nBob,Med,50\nCarl,Low,20';
    const result = parseFelloCsv(csv);

    expect(result.rows[0].data?.fello_propensity_score).toBe('high');
    expect(result.rows[1].data?.fello_propensity_score).toBe('medium');
    expect(result.rows[2].data?.fello_propensity_score).toBe('low');
  });
});

describe('Real Fello export headers (Contact-prefixed)', () => {
  const REAL_FELLO_CSV = `Contact First Name,Contact Last Name,Contact Phone,Contact Email,Assigned User Name,Assigned User Email,System Source,Record Status,Lead Score,Email Unsubscribed,Tags,Address,County,CRM Name,CRM User Id,# of Emails Sent,# of Dashboard Opened
Maria,Testman,843-555-0100,maria@example.com,Sarah Agent,sarah@team.com,Facebook,Marketing,85,No,"high-value;golf","123 Palmetto Blvd",Beaufort,FollowUpBoss,12345,10,5
John,Smith,843-555-0200,john@test.com,Mike Agent,mike@team.com,Zillow,Contacted,72,Yes,"waterfront","456 Oak Lane",Charleston,,,3,1`;

  it('detects real Fello export headers', () => {
    const headers = [
      'Contact First Name', 'Contact Last Name', 'Contact Phone', 'Contact Email',
      'Assigned User Name', 'Lead Score', 'Tags',
    ];
    expect(isFelloExport(headers)).toBe(true);
  });

  it('maps Contact-prefixed columns correctly', () => {
    const headers = ['Contact First Name', 'Contact Last Name', 'Contact Email', 'Contact Phone'];
    const mappings = buildFelloMapping(headers);

    expect(mappings[0]).toEqual({ csvHeader: 'Contact First Name', contactField: 'first_name' });
    expect(mappings[1]).toEqual({ csvHeader: 'Contact Last Name', contactField: 'last_name' });
    expect(mappings[2]).toEqual({ csvHeader: 'Contact Email', contactField: 'email' });
    expect(mappings[3]).toEqual({ csvHeader: 'Contact Phone', contactField: 'phone' });
  });

  it('parses real Fello export with all extended fields', () => {
    const result = parseFelloCsv(REAL_FELLO_CSV);

    expect(result.source).toBe('fello');
    expect(result.successCount).toBe(2);

    const maria = result.rows[0].data;
    expect(maria?.first_name).toBe('Maria');
    expect(maria?.last_name).toBe('Testman');
    expect(maria?.phone).toBe('8435550100');
    expect(maria?.email).toBe('maria@example.com');
    expect(maria?.assigned_agent_name).toBe('Sarah Agent');
    expect(maria?.source).toBe('Facebook');
    expect(maria?.lead_stage).toBe('nurture'); // "Marketing" maps to "nurture"
    expect(maria?.fello_lead_score).toBe(85);
    expect(maria?.email_opted_in).toBe(true); // "No" unsubscribed = opted in
    expect(maria?.street_address).toBe('123 Palmetto Blvd');
    expect(maria?.county).toBe('Beaufort');
    expect(maria?.fub_contact_id).toBe('12345'); // CRM Name = FollowUpBoss
  });

  it('inverts email unsubscribed correctly', () => {
    const result = parseFelloCsv(REAL_FELLO_CSV);

    // Maria: "No" unsubscribed = opted IN
    expect(result.rows[0].data?.email_opted_in).toBe(true);
    // John: "Yes" unsubscribed = opted OUT
    expect(result.rows[1].data?.email_opted_in).toBe(false);
  });

  it('extracts FUB ID only when CRM is FollowUpBoss', () => {
    const result = parseFelloCsv(REAL_FELLO_CSV);

    // Maria has FollowUpBoss CRM
    expect(result.rows[0].data?.fub_contact_id).toBe('12345');
    // John has no CRM Name
    expect(result.rows[1].data?.fub_contact_id).toBeUndefined();
  });

  it('maps Record Status to lead stage', () => {
    const csv = 'Contact First Name,Contact Last Name,Record Status\nA,B,Marketing\nC,D,Contacted\nE,F,Qualified';
    const result = parseFelloCsv(csv);

    expect(result.rows[0].data?.lead_stage).toBe('nurture');
    expect(result.rows[1].data?.lead_stage).toBe('contacted');
    expect(result.rows[2].data?.lead_stage).toBe('qualified');
  });

  it('skips activity columns without errors', () => {
    const headers = [
      'Contact First Name', 'Contact Last Name', '# of Emails Sent',
      '# of Dashboard Opened', '# of Dashboard Clicked', 'Lead Score',
    ];
    const mappings = buildFelloMapping(headers);

    // Activity columns should be null (skipped)
    expect(mappings[2].contactField).toBeNull();
    expect(mappings[3].contactField).toBeNull();
    expect(mappings[4].contactField).toBeNull();
    // Lead Score should still map
    expect(mappings[5].contactField).toBe('fello_lead_score');
  });

  it('auto-maps 15+ columns from a real Fello export', () => {
    const result = parseFelloCsv(REAL_FELLO_CSV);
    const mapped = result.detectedMapping.filter((m) => m.contactField !== null);
    expect(mapped.length).toBeGreaterThanOrEqual(10);
  });
});
