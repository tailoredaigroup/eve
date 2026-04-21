import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const sql = fs.readFileSync(
  path.resolve(__dirname, '../../../supabase/migrations/012_weekly_digests.sql'),
  'utf-8'
);

describe('012_weekly_digests migration', () => {
  it('creates weekly_digests table', () => {
    expect(sql).toContain('CREATE TABLE weekly_digests');
    expect(sql).toContain('week_start DATE NOT NULL UNIQUE');
    expect(sql).toContain('content TEXT NOT NULL');
    expect(sql).toContain("metadata JSONB DEFAULT '{}'");
  });

  it('enables RLS', () => {
    expect(sql).toContain('ALTER TABLE weekly_digests ENABLE ROW LEVEL SECURITY');
  });

  it('admin can read digests', () => {
    expect(sql).toContain('admin_read_digests');
    expect(sql).toContain("a.role = 'admin'");
  });
});
