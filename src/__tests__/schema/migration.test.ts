import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

// Validate the SQL migration file structure
describe('Database Migration 001', () => {
  const migrationPath = join(process.cwd(), 'supabase/migrations/001_initial_schema.sql');
  let sql: string;

  try {
    sql = readFileSync(migrationPath, 'utf-8');
  } catch {
    sql = '';
  }

  it('migration file exists and is non-empty', () => {
    expect(sql.length).toBeGreaterThan(0);
  });

  it('creates pg_trgm extension', () => {
    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  });

  // Core tables
  it('creates agents table', () => {
    expect(sql).toContain('CREATE TABLE agents');
  });

  it('creates contacts table', () => {
    expect(sql).toContain('CREATE TABLE contacts');
  });

  it('creates ingestion_log table', () => {
    expect(sql).toContain('CREATE TABLE ingestion_log');
  });

  it('creates import_batches table', () => {
    expect(sql).toContain('CREATE TABLE import_batches');
  });

  it('creates marketing_actions table', () => {
    expect(sql).toContain('CREATE TABLE marketing_actions');
  });

  it('creates routing_rules table', () => {
    expect(sql).toContain('CREATE TABLE routing_rules');
  });

  it('creates score_history table', () => {
    expect(sql).toContain('CREATE TABLE score_history');
  });

  // RLS
  it('enables RLS on all tables', () => {
    const tables = [
      'agents', 'contacts', 'ingestion_log', 'import_batches',
      'marketing_actions', 'routing_rules', 'score_history',
    ];
    for (const table of tables) {
      expect(sql, `RLS should be enabled on ${table}`).toContain(
        `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`
      );
    }
  });

  // Indexes
  it('creates fuzzy matching indexes', () => {
    expect(sql).toContain('idx_contacts_name_trgm');
    expect(sql).toContain('idx_contacts_address_trgm');
    expect(sql).toContain('gin_trgm_ops');
  });

  it('creates contact lookup indexes', () => {
    expect(sql).toContain('idx_contacts_email');
    expect(sql).toContain('idx_contacts_phone');
    expect(sql).toContain('idx_contacts_composite_score');
    expect(sql).toContain('idx_contacts_lead_temp');
  });

  it('creates GIN indexes for array columns', () => {
    expect(sql).toContain('idx_contacts_tags');
    expect(sql).toContain('idx_contacts_segments');
    expect(sql).toContain('USING GIN(tags)');
    expect(sql).toContain('USING GIN(segments)');
  });

  // Triggers
  it('creates updated_at trigger function', () => {
    expect(sql).toContain('update_updated_at');
    expect(sql).toContain('NEW.updated_at = now()');
  });

  it('creates triggers for contacts, agents, and routing_rules', () => {
    expect(sql).toContain('contacts_updated_at');
    expect(sql).toContain('agents_updated_at');
    expect(sql).toContain('routing_rules_updated_at');
  });

  // Contact field constraints
  it('has lead_temperature check constraint', () => {
    expect(sql).toContain("'hot', 'warm', 'cool', 'cold', 'dead'");
  });

  it('has lead_stage check constraint', () => {
    expect(sql).toContain("'new', 'contacted', 'engaged', 'qualified'");
    expect(sql).toContain("'appointment_set', 'listing_signed', 'under_contract'");
  });

  it('has original_source check constraint', () => {
    expect(sql).toContain("'fello', 'fub', 'website', 'facebook', 'zillow'");
  });

  it('has marketing channel check constraint', () => {
    expect(sql).toContain("'email', 'postcard', 'facebook_ad', 'google_ad'");
    expect(sql).toContain("'sms', 'ringless_voicemail', 'phone_call'");
  });

  // Service role policies
  it('creates service role bypass policies', () => {
    expect(sql).toContain('agents_service');
    expect(sql).toContain('contacts_service');
    expect(sql).toContain('TO service_role');
  });

  // Admin-only operations
  it('restricts agent management to admins', () => {
    expect(sql).toContain('agents_admin_insert');
    expect(sql).toContain('agents_admin_update');
    expect(sql).toContain('agents_admin_delete');
    expect(sql).toContain("a.role = 'admin'");
  });

  it('restricts contact deletion to admins', () => {
    // contacts_delete policy should check for admin role
    expect(sql).toMatch(/contacts[\s\S]*FOR DELETE[\s\S]*role = 'admin'/);
  });

  it('restricts routing rule modification to admins', () => {
    expect(sql).toContain('routing_admin_insert');
    expect(sql).toContain('routing_admin_update');
    expect(sql).toContain('routing_admin_delete');
  });
});

describe('Database Migration 006 - Audit Log', () => {
  const migrationPath = join(process.cwd(), 'supabase/migrations/006_audit_log.sql');
  let sql: string;

  try {
    sql = readFileSync(migrationPath, 'utf-8');
  } catch {
    sql = '';
  }

  it('migration file exists', () => {
    expect(sql.length).toBeGreaterThan(0);
  });

  it('creates audit_log table', () => {
    expect(sql).toContain('CREATE TABLE');
    expect(sql).toContain('audit_log');
  });

  it('has required columns', () => {
    expect(sql).toContain('user_id');
    expect(sql).toContain('action');
    expect(sql).toContain('target_ids');
    expect(sql).toContain('metadata');
    expect(sql).toContain('created_at');
  });

  it('enables RLS', () => {
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
  });

  it('creates service role policy', () => {
    expect(sql).toContain('audit_log_service');
    expect(sql).toContain('service_role');
  });

  it('restricts reads to admins', () => {
    expect(sql).toContain('audit_log_admin_read');
    expect(sql).toContain("role = 'admin'");
  });

  it('creates indexes for querying', () => {
    expect(sql).toContain('idx_audit_log_action');
    expect(sql).toContain('idx_audit_log_created_at');
    expect(sql).toContain('idx_audit_log_user_id');
  });
});
