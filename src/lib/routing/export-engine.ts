/**
 * Export Engine
 *
 * Generates channel-ready CSV files from contact data.
 * Each format matches the expected input of the destination platform.
 */

import type { Contact, MarketingChannel } from '@/types';

export interface ExportResult {
  csv: string;
  filename: string;
  channel: MarketingChannel;
  contactCount: number;
  headers: string[];
}

/**
 * Email export: ready for YAMM / Resend
 */
export function exportEmailCsv(contacts: Contact[]): ExportResult {
  const eligible = contacts.filter(
    (c) => c.email && c.email_opted_in && !c.do_not_contact
  );

  const headers = [
    'Email',
    'First Name',
    'Last Name',
    'Community',
    'Property Value',
    'Equity Amount',
    'Lead Score',
    'Temperature',
  ];

  const rows = eligible.map((c) => [
    c.email ?? '',
    c.first_name,
    c.last_name,
    c.community ?? '',
    c.property_value ? String(c.property_value) : '',
    c.equity_amount ? String(c.equity_amount) : '',
    c.ncc_composite_score !== null ? String(c.ncc_composite_score) : '',
    c.lead_temperature ?? '',
  ]);

  return {
    csv: toCsv(headers, rows),
    filename: `ncc-email-export-${dateStamp()}.csv`,
    channel: 'email',
    contactCount: eligible.length,
    headers,
  };
}

/**
 * Postcard export: ready for print service
 */
export function exportPostcardCsv(contacts: Contact[]): ExportResult {
  const eligible = contacts.filter(
    (c) =>
      c.street_address &&
      c.city &&
      c.state &&
      c.zip &&
      c.mail_opted_in &&
      !c.do_not_contact
  );

  const headers = [
    'First Name',
    'Last Name',
    'Street Address',
    'City',
    'State',
    'ZIP',
    'Property Value',
    'Community',
  ];

  const rows = eligible.map((c) => [
    c.first_name,
    c.last_name,
    c.street_address ?? '',
    c.city ?? '',
    c.state ?? '',
    c.zip ?? '',
    c.property_value ? String(c.property_value) : '',
    c.community ?? '',
  ]);

  return {
    csv: toCsv(headers, rows),
    filename: `ncc-postcard-export-${dateStamp()}.csv`,
    channel: 'postcard',
    contactCount: eligible.length,
    headers,
  };
}

/**
 * Facebook Custom Audience export: matches Facebook's required format
 */
export function exportFacebookCsv(contacts: Contact[]): ExportResult {
  const eligible = contacts.filter(
    (c) => (c.email || c.phone) && !c.do_not_contact
  );

  const headers = [
    'email',
    'phone',
    'fn',
    'ln',
    'ct',
    'st',
    'zip',
  ];

  const rows = eligible.map((c) => [
    c.email?.toLowerCase() ?? '',
    c.phone ?? '',
    c.first_name.toLowerCase(),
    c.last_name.toLowerCase(),
    c.city?.toLowerCase() ?? '',
    c.state?.toLowerCase() ?? '',
    c.zip ?? '',
  ]);

  return {
    csv: toCsv(headers, rows),
    filename: `ncc-facebook-audience-${dateStamp()}.csv`,
    channel: 'facebook_ad',
    contactCount: eligible.length,
    headers,
  };
}

/**
 * SMS export: ready for SMS platform
 */
export function exportSmsCsv(contacts: Contact[]): ExportResult {
  const eligible = contacts.filter(
    (c) => c.phone && c.sms_opted_in && !c.do_not_contact
  );

  const headers = [
    'Phone',
    'First Name',
    'Last Name',
    'Community',
    'Property Value',
    'Lead Score',
  ];

  const rows = eligible.map((c) => [
    c.phone ?? '',
    c.first_name,
    c.last_name,
    c.community ?? '',
    c.property_value ? String(c.property_value) : '',
    c.ncc_composite_score !== null ? String(c.ncc_composite_score) : '',
  ]);

  return {
    csv: toCsv(headers, rows),
    filename: `ncc-sms-export-${dateStamp()}.csv`,
    channel: 'sms',
    contactCount: eligible.length,
    headers,
  };
}

/**
 * Export contacts by channel type.
 */
export function exportByChannel(
  contacts: Contact[],
  channel: MarketingChannel
): ExportResult {
  switch (channel) {
    case 'email':
      return exportEmailCsv(contacts);
    case 'postcard':
      return exportPostcardCsv(contacts);
    case 'facebook_ad':
    case 'google_ad':
      return exportFacebookCsv(contacts);
    case 'sms':
    case 'ringless_voicemail':
      return exportSmsCsv(contacts);
    case 'phone_call':
      return exportSmsCsv(contacts); // Same format for phone calls
    default:
      return exportEmailCsv(contacts);
  }
}

// ============================================================
// Helpers
// ============================================================

function toCsv(headers: string[], rows: string[][]): string {
  const escape = (val: string) => {
    if (val.includes(',') || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const lines = [
    headers.map(escape).join(','),
    ...rows.map((row) => row.map(escape).join(',')),
  ];

  return lines.join('\n');
}

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}
