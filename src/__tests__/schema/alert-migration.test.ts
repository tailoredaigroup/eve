import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const sql = fs.readFileSync(
  path.resolve(__dirname, '../../../supabase/migrations/011_alert_tables.sql'),
  'utf-8'
);

describe('011_alert_tables migration', () => {
  it('creates alert_events table with correct columns and constraints', () => {
    expect(sql).toContain('CREATE TABLE alert_events');
    expect(sql).toContain("alert_type TEXT NOT NULL CHECK (alert_type IN ('hot_lead', 'stale_lead', 'score_spike', 'unassigned_hot'))");
    expect(sql).toContain("channel TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'slack'))");
    expect(sql).toContain("status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'dismissed'))");
    expect(sql).toContain('dedup_key TEXT NOT NULL UNIQUE');
  });

  it('creates required indexes on alert_events', () => {
    expect(sql).toContain('idx_alert_events_status');
    expect(sql).toContain('idx_alert_events_recipient');
    expect(sql).toContain('idx_alert_events_contact');
  });

  it('creates user_alert_preferences table', () => {
    expect(sql).toContain('CREATE TABLE user_alert_preferences');
    expect(sql).toContain('user_id UUID PRIMARY KEY');
    expect(sql).toContain('email_enabled BOOLEAN DEFAULT TRUE');
    expect(sql).toContain('slack_enabled BOOLEAN DEFAULT FALSE');
    expect(sql).toContain('slack_webhook_url TEXT');
    expect(sql).toContain('alert_types JSONB');
  });

  it('enables RLS on both tables', () => {
    expect(sql).toContain('ALTER TABLE alert_events ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('ALTER TABLE user_alert_preferences ENABLE ROW LEVEL SECURITY');
  });

  it('users can see own alerts', () => {
    expect(sql).toContain('user_own_alerts');
  });

  it('users can dismiss own alerts', () => {
    expect(sql).toContain('user_dismiss_own_alerts');
  });

  it('admin sees all alerts', () => {
    expect(sql).toContain('admin_all_alerts');
  });

  it('users can manage own preferences', () => {
    expect(sql).toContain('user_own_prefs');
  });
});
