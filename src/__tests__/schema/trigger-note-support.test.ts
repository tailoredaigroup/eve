import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const migrationPath = path.resolve(__dirname, '../../../supabase/migrations/009_trigger_note_support.sql');
const sql = fs.readFileSync(migrationPath, 'utf-8');

describe('009_trigger_note_support migration', () => {
  it('reads app.current_note session variable', () => {
    expect(sql).toContain("current_setting('app.current_note', true)");
  });

  it('attaches note to last_agent_contact events only', () => {
    expect(sql).toContain("IF col = 'last_agent_contact' AND note_text IS NOT NULL");
    expect(sql).toContain("jsonb_build_object('note', note_text)");
  });

  it('tracks last_agent_contact field', () => {
    expect(sql).toContain("'last_agent_contact'");
  });

  it('tracks total_interactions field', () => {
    expect(sql).toContain("'total_interactions'");
  });

  it('maps last_agent_contact to agent_contact event type', () => {
    expect(sql).toContain("WHEN 'last_agent_contact' THEN 'agent_contact'");
  });

  it('declares note_text and meta variables', () => {
    expect(sql).toContain('note_text TEXT');
    expect(sql).toContain('meta JSONB');
  });
});
