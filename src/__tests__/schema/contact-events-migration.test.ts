import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const migrationPath = path.resolve(__dirname, '../../../supabase/migrations/007_contact_events.sql');
const sql = fs.readFileSync(migrationPath, 'utf-8');

describe('007_contact_events migration', () => {
  it('creates contact_events table with correct columns', () => {
    expect(sql).toContain('CREATE TABLE contact_events');
    expect(sql).toContain('id UUID PRIMARY KEY DEFAULT gen_random_uuid()');
    expect(sql).toContain('contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE');
    expect(sql).toContain('event_type TEXT NOT NULL');
    expect(sql).toContain('field_name TEXT');
    expect(sql).toContain('old_value JSONB');
    expect(sql).toContain('new_value JSONB');
    expect(sql).toContain("metadata JSONB DEFAULT '{}'");
    expect(sql).toContain("actor_type TEXT NOT NULL DEFAULT 'system'");
    expect(sql).toContain('actor_id TEXT');
    expect(sql).toContain('created_at TIMESTAMPTZ DEFAULT NOW()');
  });

  it('creates all required indexes', () => {
    expect(sql).toContain('CREATE INDEX idx_contact_events_contact ON contact_events(contact_id, created_at DESC)');
    expect(sql).toContain('CREATE INDEX idx_contact_events_type ON contact_events(event_type, created_at DESC)');
    expect(sql).toContain('CREATE INDEX idx_contact_events_actor ON contact_events(actor_id, created_at DESC)');
  });

  it('enables row level security', () => {
    expect(sql).toContain('ALTER TABLE contact_events ENABLE ROW LEVEL SECURITY');
  });

  it('has service_role bypass policy', () => {
    expect(sql).toContain('service_role_all_events');
    expect(sql).toContain('FOR ALL TO service_role');
  });

  it('has admin read-all policy', () => {
    expect(sql).toContain('admin_all_events');
    expect(sql).toContain("a.role = 'admin'");
  });

  it('has agent own-contact-events policy', () => {
    expect(sql).toContain('agent_own_contact_events');
    expect(sql).toContain('c.assigned_agent_id');
  });

  it('creates trigger function fn_capture_contact_changes', () => {
    expect(sql).toContain('CREATE OR REPLACE FUNCTION fn_capture_contact_changes()');
    expect(sql).toContain('RETURNS TRIGGER');
    expect(sql).toContain('LANGUAGE plpgsql');
  });

  it('trigger function reads actor from session variable', () => {
    expect(sql).toContain("current_setting('app.current_user_id', true)");
    expect(sql).toContain("'system'");
  });

  it('trigger function tracks all required fields', () => {
    const trackedFields = [
      'lead_stage', 'lead_temperature', 'ncc_composite_score',
      'assigned_agent_id', 'tags', 'segments',
      'email', 'phone', 'first_name', 'last_name',
      'street_address', 'city', 'state', 'zip',
      'community', 'original_source', 'fello_lead_score',
      'fello_propensity_score', 'property_value', 'equity_percentage',
      'email_opted_in', 'sms_opted_in', 'mail_opted_in',
    ];
    for (const field of trackedFields) {
      expect(sql).toContain(`'${field}'`);
    }
  });

  it('trigger function maps event types correctly', () => {
    expect(sql).toContain("WHEN 'lead_stage' THEN 'stage_change'");
    expect(sql).toContain("WHEN 'lead_temperature' THEN 'temperature_change'");
    expect(sql).toContain("WHEN 'ncc_composite_score' THEN 'score_change'");
    expect(sql).toContain("WHEN 'assigned_agent_id' THEN 'assignment_change'");
    expect(sql).toContain("WHEN 'tags' THEN 'tag_change'");
    expect(sql).toContain("ELSE 'field_change'");
  });

  it('trigger uses IS DISTINCT FROM for null-safe comparison', () => {
    expect(sql).toContain('IS DISTINCT FROM');
  });

  it('creates AFTER UPDATE trigger on contacts', () => {
    expect(sql).toContain('CREATE TRIGGER trg_contact_changes');
    expect(sql).toContain('AFTER UPDATE ON contacts');
    expect(sql).toContain('EXECUTE FUNCTION fn_capture_contact_changes()');
  });

  it('creates AFTER INSERT trigger on contacts', () => {
    expect(sql).toContain('CREATE TRIGGER trg_contact_insert');
    expect(sql).toContain('AFTER INSERT ON contacts');
  });

  it('handles INSERT vs UPDATE differently in trigger function', () => {
    expect(sql).toContain("IF TG_OP = 'INSERT'");
    expect(sql).toContain("ELSIF TG_OP = 'UPDATE'");
  });

  it('does not contain any INSERT into contact_events from application code patterns', () => {
    // The only INSERTs should be inside the trigger function
    const insertCount = (sql.match(/INSERT INTO contact_events/g) || []).length;
    // Should have exactly 2: one for INSERT trigger path, one for UPDATE trigger path
    expect(insertCount).toBe(2);
  });
});
