-- Migration 014: Agent Compliance Profiles
-- Adds professional profiles (licensing, E&O insurance, credentials, bio)
-- and multi-state license tracking for agents.

-- ============================================================
-- Agent Profiles (one-to-one with agents)
-- ============================================================

CREATE TABLE IF NOT EXISTS agent_profiles (
  agent_id UUID PRIMARY KEY REFERENCES agents(id) ON DELETE CASCADE,

  -- Professional Bio
  bio TEXT,
  headshot_url TEXT,
  phone TEXT,

  -- Licensing (primary)
  license_type TEXT CHECK (license_type IN ('associate', 'broker', 'broker_in_charge', 'property_manager')),
  license_number TEXT,
  license_state TEXT DEFAULT 'SC',
  license_expiration DATE,
  license_status TEXT CHECK (license_status IN ('active', 'inactive', 'expired', 'pending')) DEFAULT 'active',

  -- Continuing Education
  ce_hours_completed NUMERIC(5,1) DEFAULT 0,
  ce_hours_required NUMERIC(5,1) DEFAULT 10,
  ce_renewal_deadline DATE,

  -- E&O Insurance
  eo_carrier TEXT,
  eo_policy_number TEXT,
  eo_expiration DATE,
  eo_coverage_amount TEXT,

  -- Professional Designations (JSONB array)
  designations JSONB DEFAULT '[]',

  -- MLS Information
  mls_id TEXT,
  mls_board TEXT,

  -- NAR/Association
  nar_member BOOLEAN DEFAULT FALSE,
  local_association TEXT,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- Agent Licenses (multi-state: SC + GA, SC + NC, etc.)
-- ============================================================

CREATE TABLE IF NOT EXISTS agent_licenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  license_state TEXT NOT NULL,
  license_number TEXT NOT NULL,
  license_type TEXT CHECK (license_type IN ('associate', 'broker', 'broker_in_charge', 'property_manager')),
  license_expiration DATE,
  license_status TEXT CHECK (license_status IN ('active', 'inactive', 'expired', 'pending')) DEFAULT 'active',
  is_primary BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(agent_id, license_state)
);

-- ============================================================
-- Indexes
-- ============================================================

CREATE INDEX idx_agent_licenses_agent_id ON agent_licenses(agent_id);
CREATE INDEX idx_agent_profiles_license_expiration ON agent_profiles(license_expiration) WHERE license_expiration IS NOT NULL;
CREATE INDEX idx_agent_profiles_eo_expiration ON agent_profiles(eo_expiration) WHERE eo_expiration IS NOT NULL;
CREATE INDEX idx_agent_profiles_ce_deadline ON agent_profiles(ce_renewal_deadline) WHERE ce_renewal_deadline IS NOT NULL;

-- ============================================================
-- Updated_at trigger (reuses existing function from migration 001)
-- ============================================================

CREATE TRIGGER set_agent_profiles_updated_at
  BEFORE UPDATE ON agent_profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- Row Level Security
-- ============================================================

ALTER TABLE agent_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_licenses ENABLE ROW LEVEL SECURITY;

-- Service role bypasses RLS
CREATE POLICY agent_profiles_service ON agent_profiles
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

CREATE POLICY agent_licenses_service ON agent_licenses
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- Authenticated users can read all profiles (team visibility)
CREATE POLICY agent_profiles_select ON agent_profiles
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.is_active = true
    )
  );

CREATE POLICY agent_licenses_select ON agent_licenses
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.is_active = true
    )
  );

-- Agents can insert/update their own profile
CREATE POLICY agent_profiles_insert_own ON agent_profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    agent_id IN (
      SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
    )
  );

CREATE POLICY agent_profiles_update_own ON agent_profiles
  FOR UPDATE TO authenticated
  USING (
    agent_id IN (
      SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
    )
  );

CREATE POLICY agent_licenses_insert_own ON agent_licenses
  FOR INSERT TO authenticated
  WITH CHECK (
    agent_id IN (
      SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
    )
  );

CREATE POLICY agent_licenses_delete_own ON agent_licenses
  FOR DELETE TO authenticated
  USING (
    agent_id IN (
      SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
    )
  );

-- Admins can insert/update/delete any profile or license
CREATE POLICY agent_profiles_admin_insert ON agent_profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY agent_profiles_admin_update ON agent_profiles
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY agent_licenses_admin_insert ON agent_licenses
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY agent_licenses_admin_update ON agent_licenses
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY agent_licenses_admin_delete ON agent_licenses
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

-- ============================================================
-- Add new alert types to alert_events check constraint
-- ============================================================

-- Drop existing constraint and recreate with new types
ALTER TABLE alert_events DROP CONSTRAINT IF EXISTS alert_events_alert_type_check;
ALTER TABLE alert_events ADD CONSTRAINT alert_events_alert_type_check
  CHECK (alert_type IN ('hot_lead', 'stale_lead', 'score_spike', 'unassigned_hot', 'license_expiring', 'eo_expiring', 'ce_incomplete'));
