-- Migration 010: Intelligence Tables (Slice 2)
-- Staleness configuration, pre-computed contact intelligence, and job run tracking.

-- ============================================================
-- Table: staleness_config
-- ============================================================

CREATE TABLE staleness_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_temperature TEXT NOT NULL UNIQUE,
  stale_days INTEGER NOT NULL,
  escalation_days INTEGER NOT NULL DEFAULT 2,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE staleness_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_all_staleness" ON staleness_config
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

CREATE POLICY "authenticated_read_staleness" ON staleness_config
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "admin_write_staleness" ON staleness_config
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

-- Seed defaults
INSERT INTO staleness_config (lead_temperature, stale_days, escalation_days) VALUES
  ('hot', 3, 1),
  ('warm', 7, 2),
  ('cool', 14, 3),
  ('cold', 30, 7),
  ('dead', 90, 14);

CREATE TRIGGER update_staleness_config_updated_at
  BEFORE UPDATE ON staleness_config
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- Table: contact_intelligence
-- ============================================================

CREATE TABLE contact_intelligence (
  contact_id UUID PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE,
  score_trajectory TEXT CHECK (score_trajectory IN ('rising', 'falling', 'stable')),
  score_30d_delta INTEGER DEFAULT 0,
  last_meaningful_contact_at TIMESTAMPTZ,
  last_contact_note TEXT,
  days_since_contact INTEGER,
  relationship_health TEXT CHECK (relationship_health IN ('strong', 'cooling', 'cold', 'lost')),
  key_events_since_last_contact JSONB DEFAULT '[]',
  needs_attention BOOLEAN DEFAULT FALSE,
  attention_reason TEXT,
  is_stale BOOLEAN DEFAULT FALSE,
  stale_reason TEXT,
  computed_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE contact_intelligence ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_all_intelligence" ON contact_intelligence
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- Admin sees all
CREATE POLICY "admin_all_intelligence" ON contact_intelligence
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

-- Agent sees own contacts
CREATE POLICY "agent_own_intelligence" ON contact_intelligence
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM contacts c
      WHERE c.id = contact_intelligence.contact_id
      AND c.assigned_agent_id::text = (
        SELECT a.id::text FROM agents a WHERE a.auth_user_id = auth.uid()::text
      )
    )
  );

-- ============================================================
-- Table: job_runs
-- ============================================================

CREATE TABLE job_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_name TEXT NOT NULL,
  run_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed')),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  records_processed INTEGER DEFAULT 0,
  metadata JSONB DEFAULT '{}',
  UNIQUE(job_name, run_date)
);

ALTER TABLE job_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_all_job_runs" ON job_runs
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

CREATE POLICY "admin_read_job_runs" ON job_runs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );
