import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const migrationPath = path.resolve(__dirname, '../../../supabase/migrations/010_intelligence_tables.sql');
const sql = fs.readFileSync(migrationPath, 'utf-8');

describe('010_intelligence_tables migration', () => {
  it('creates staleness_config table', () => {
    expect(sql).toContain('CREATE TABLE staleness_config');
    expect(sql).toContain('lead_temperature TEXT NOT NULL UNIQUE');
    expect(sql).toContain('stale_days INTEGER NOT NULL');
    expect(sql).toContain('escalation_days INTEGER NOT NULL DEFAULT 2');
  });

  it('seeds staleness_config with correct defaults', () => {
    expect(sql).toContain("('hot', 3, 1)");
    expect(sql).toContain("('warm', 7, 2)");
    expect(sql).toContain("('cool', 14, 3)");
    expect(sql).toContain("('cold', 30, 7)");
    expect(sql).toContain("('dead', 90, 14)");
  });

  it('creates contact_intelligence table', () => {
    expect(sql).toContain('CREATE TABLE contact_intelligence');
    expect(sql).toContain('contact_id UUID PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE');
    expect(sql).toContain("score_trajectory TEXT CHECK (score_trajectory IN ('rising', 'falling', 'stable'))");
    expect(sql).toContain('score_30d_delta INTEGER DEFAULT 0');
    expect(sql).toContain('last_meaningful_contact_at TIMESTAMPTZ');
    expect(sql).toContain('last_contact_note TEXT');
    expect(sql).toContain('days_since_contact INTEGER');
    expect(sql).toContain("relationship_health TEXT CHECK (relationship_health IN ('strong', 'cooling', 'cold', 'lost'))");
    expect(sql).toContain('needs_attention BOOLEAN DEFAULT FALSE');
    expect(sql).toContain('is_stale BOOLEAN DEFAULT FALSE');
  });

  it('creates job_runs table with unique constraint', () => {
    expect(sql).toContain('CREATE TABLE job_runs');
    expect(sql).toContain("status TEXT NOT NULL DEFAULT 'running'");
    expect(sql).toContain('UNIQUE(job_name, run_date)');
  });

  it('enables RLS on all tables', () => {
    expect(sql).toContain('ALTER TABLE staleness_config ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('ALTER TABLE contact_intelligence ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('ALTER TABLE job_runs ENABLE ROW LEVEL SECURITY');
  });

  it('has admin + agent RLS on contact_intelligence', () => {
    expect(sql).toContain('admin_all_intelligence');
    expect(sql).toContain('agent_own_intelligence');
  });

  it('staleness_config readable by all authenticated users', () => {
    expect(sql).toContain('authenticated_read_staleness');
  });
});
