import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const migrationPath = path.resolve(__dirname, '../../../supabase/migrations/008_context_notes.sql');
const sql = fs.readFileSync(migrationPath, 'utf-8');

describe('008_context_notes migration', () => {
  it('creates context_notes table with correct columns', () => {
    expect(sql).toContain('CREATE TABLE context_notes');
    expect(sql).toContain('id UUID PRIMARY KEY DEFAULT gen_random_uuid()');
    expect(sql).toContain("entity_type TEXT NOT NULL CHECK (entity_type IN ('contact', 'agent'))");
    expect(sql).toContain('entity_id UUID NOT NULL');
    expect(sql).toContain('note TEXT NOT NULL');
    expect(sql).toContain('is_active BOOLEAN DEFAULT TRUE');
    expect(sql).toContain('created_by UUID NOT NULL');
    expect(sql).toContain('expires_at TIMESTAMPTZ');
    expect(sql).toContain('created_at TIMESTAMPTZ DEFAULT NOW()');
    expect(sql).toContain('updated_at TIMESTAMPTZ DEFAULT NOW()');
  });

  it('creates entity index', () => {
    expect(sql).toContain('CREATE INDEX idx_context_notes_entity ON context_notes(entity_type, entity_id, is_active)');
  });

  it('creates expiration index', () => {
    expect(sql).toContain('CREATE INDEX idx_context_notes_expires ON context_notes(expires_at)');
  });

  it('enables row level security', () => {
    expect(sql).toContain('ALTER TABLE context_notes ENABLE ROW LEVEL SECURITY');
  });

  it('has service_role bypass policy', () => {
    expect(sql).toContain('service_role_all_context_notes');
    expect(sql).toContain('FOR ALL TO service_role');
  });

  it('has admin-only policy with both USING and WITH CHECK', () => {
    expect(sql).toContain('admin_all_context_notes');
    expect(sql).toContain("a.role = 'admin'");
    expect(sql).toContain('WITH CHECK');
  });

  it('has no agent access policy (admin only)', () => {
    // No policy named agent_* for context_notes
    expect(sql).not.toMatch(/agent_.*context_notes/);
  });

  it('has updated_at trigger', () => {
    expect(sql).toContain('update_context_notes_updated_at');
    expect(sql).toContain('BEFORE UPDATE ON context_notes');
  });
});
