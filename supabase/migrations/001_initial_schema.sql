-- NCC Clearinghouse: Initial Schema
-- Migration 001: Core tables, indexes, RLS policies, pg_trgm

-- ============================================================
-- Extensions
-- ============================================================
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ============================================================
-- Agents table (NCC team members)
-- ============================================================
CREATE TABLE agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clerk_user_id TEXT UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  fello_user_id TEXT,
  fub_user_id TEXT,
  role TEXT NOT NULL DEFAULT 'agent' CHECK (role IN ('admin', 'agent')),
  is_active BOOLEAN DEFAULT true,
  round_robin_weight INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- Contacts table (the "clean water" output)
-- ============================================================
CREATE TABLE contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Identity (deduplicated, validated)
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT,
  email_status TEXT CHECK (email_status IN ('valid', 'invalid', 'unknown', 'bounced')),
  phone TEXT,
  phone_status TEXT CHECK (phone_status IN ('valid', 'dnc', 'invalid', 'unknown')),
  phone_secondary TEXT,

  -- Address (property-linked)
  street_address TEXT,
  city TEXT,
  state TEXT DEFAULT 'SC',
  zip TEXT,
  county TEXT,
  community TEXT,

  -- Property Intelligence (from Fello enrichment)
  property_value NUMERIC,
  equity_amount NUMERIC,
  equity_percentage NUMERIC,
  mortgage_balance NUMERIC,
  ltv_ratio NUMERIC,
  years_owned NUMERIC,
  last_sold_date DATE,
  last_sold_price NUMERIC,

  -- Scoring (multi-dimensional)
  fello_lead_score INTEGER,
  fello_propensity_score TEXT CHECK (fello_propensity_score IN ('high', 'medium', 'low')),
  ncc_composite_score INTEGER,
  lead_temperature TEXT CHECK (lead_temperature IN ('hot', 'warm', 'cool', 'cold', 'dead')),

  -- Assignment
  assigned_agent_id UUID REFERENCES agents(id),
  lead_stage TEXT CHECK (lead_stage IN (
    'new', 'contacted', 'engaged', 'qualified',
    'appointment_set', 'listing_signed', 'under_contract',
    'closed', 'lost', 'nurture'
  )) DEFAULT 'new',

  -- Segmentation
  tags TEXT[] DEFAULT '{}',
  segments TEXT[] DEFAULT '{}',

  -- Source tracking
  original_source TEXT NOT NULL CHECK (original_source IN (
    'fello', 'fub', 'website', 'facebook', 'zillow',
    'realtor_com', 'open_house', 'manual'
  )),
  source_detail TEXT,
  original_source_date TIMESTAMPTZ,

  -- Marketing preferences
  email_opted_in BOOLEAN DEFAULT true,
  sms_opted_in BOOLEAN DEFAULT false,
  mail_opted_in BOOLEAN DEFAULT true,
  do_not_contact BOOLEAN DEFAULT false,

  -- Engagement timestamps
  last_email_open TIMESTAMPTZ,
  last_email_click TIMESTAMPTZ,
  last_dashboard_view TIMESTAMPTZ,
  last_form_submission TIMESTAMPTZ,
  last_website_visit TIMESTAMPTZ,
  last_agent_contact TIMESTAMPTZ,
  total_interactions INTEGER DEFAULT 0,

  -- External IDs (for sync)
  fello_contact_id TEXT,
  fub_contact_id TEXT,

  -- Metadata
  data_quality_score INTEGER,
  last_cleaned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- Ingestion log (raw data input)
-- ============================================================
CREATE TABLE ingestion_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL,
  raw_data JSONB NOT NULL,
  status TEXT CHECK (status IN ('pending', 'processing', 'matched', 'created', 'failed', 'duplicate')) DEFAULT 'pending',
  matched_contact_id UUID REFERENCES contacts(id),
  error_message TEXT,
  batch_id UUID,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- Import batches (CSV upload tracking)
-- ============================================================
CREATE TABLE import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL,
  filename TEXT,
  total_records INTEGER,
  processed INTEGER DEFAULT 0,
  matched INTEGER DEFAULT 0,
  created INTEGER DEFAULT 0,
  failed INTEGER DEFAULT 0,
  duplicates INTEGER DEFAULT 0,
  status TEXT CHECK (status IN ('uploading', 'processing', 'complete', 'failed')) DEFAULT 'uploading',
  uploaded_by UUID REFERENCES agents(id),
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  completed_at TIMESTAMPTZ
);

-- Add foreign key from ingestion_log to import_batches
ALTER TABLE ingestion_log
  ADD CONSTRAINT fk_ingestion_batch
  FOREIGN KEY (batch_id) REFERENCES import_batches(id);

-- ============================================================
-- Marketing actions (outbound tracking)
-- ============================================================
CREATE TABLE marketing_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN (
    'email', 'postcard', 'facebook_ad', 'google_ad',
    'sms', 'ringless_voicemail', 'phone_call'
  )),
  action_type TEXT NOT NULL,
  campaign_name TEXT,
  content_summary TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- Routing rules (channel decision engine)
-- ============================================================
CREATE TABLE routing_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  priority INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  conditions JSONB NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN (
    'email', 'postcard', 'facebook_ad', 'google_ad',
    'sms', 'ringless_voicemail', 'phone_call'
  )),
  action_template TEXT,
  delay_hours INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- Score history (track score changes over time)
-- ============================================================
CREATE TABLE score_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  composite_score INTEGER NOT NULL,
  lead_temperature TEXT NOT NULL,
  score_components JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- Indexes
-- ============================================================
CREATE INDEX idx_contacts_email ON contacts(email);
CREATE INDEX idx_contacts_phone ON contacts(phone);
CREATE INDEX idx_contacts_fello_id ON contacts(fello_contact_id);
CREATE INDEX idx_contacts_fub_id ON contacts(fub_contact_id);
CREATE INDEX idx_contacts_composite_score ON contacts(ncc_composite_score DESC);
CREATE INDEX idx_contacts_lead_temp ON contacts(lead_temperature);
CREATE INDEX idx_contacts_assigned ON contacts(assigned_agent_id);
CREATE INDEX idx_contacts_tags ON contacts USING GIN(tags);
CREATE INDEX idx_contacts_segments ON contacts USING GIN(segments);
CREATE INDEX idx_contacts_community ON contacts(community);
CREATE INDEX idx_contacts_source ON contacts(original_source);
CREATE INDEX idx_contacts_stage ON contacts(lead_stage);

CREATE INDEX idx_ingestion_status ON ingestion_log(status);
CREATE INDEX idx_ingestion_batch ON ingestion_log(batch_id);

CREATE INDEX idx_marketing_contact ON marketing_actions(contact_id);
CREATE INDEX idx_marketing_channel ON marketing_actions(channel);

CREATE INDEX idx_score_history_contact ON score_history(contact_id);
CREATE INDEX idx_score_history_date ON score_history(created_at DESC);

CREATE INDEX idx_routing_active ON routing_rules(is_active, priority DESC);

-- Fuzzy matching for deduplication
CREATE INDEX idx_contacts_name_trgm ON contacts USING GIN(
  (first_name || ' ' || last_name) gin_trgm_ops
);
CREATE INDEX idx_contacts_address_trgm ON contacts USING GIN(
  street_address gin_trgm_ops
);

-- ============================================================
-- Updated_at trigger function
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER contacts_updated_at
  BEFORE UPDATE ON contacts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER agents_updated_at
  BEFORE UPDATE ON agents
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER routing_rules_updated_at
  BEFORE UPDATE ON routing_rules
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- Row Level Security
-- ============================================================

-- Enable RLS on all tables
ALTER TABLE agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingestion_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE routing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE score_history ENABLE ROW LEVEL SECURITY;

-- Service role bypasses RLS (used by our API routes)
-- Authenticated users (via Clerk JWT) get access through these policies:

-- Agents: all authenticated users can read agents
CREATE POLICY agents_select ON agents
  FOR SELECT TO authenticated
  USING (true);

-- Agents: only admins can insert/update/delete agents
CREATE POLICY agents_admin_insert ON agents
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.clerk_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY agents_admin_update ON agents
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.clerk_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY agents_admin_delete ON agents
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.clerk_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

-- Contacts: all authenticated users can CRUD
CREATE POLICY contacts_select ON contacts
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY contacts_insert ON contacts
  FOR INSERT TO authenticated
  WITH CHECK (true);

CREATE POLICY contacts_update ON contacts
  FOR UPDATE TO authenticated
  USING (true);

CREATE POLICY contacts_delete ON contacts
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.clerk_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

-- Ingestion log: all authenticated can read, insert
CREATE POLICY ingestion_select ON ingestion_log
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY ingestion_insert ON ingestion_log
  FOR INSERT TO authenticated
  WITH CHECK (true);

CREATE POLICY ingestion_update ON ingestion_log
  FOR UPDATE TO authenticated
  USING (true);

-- Import batches: all authenticated
CREATE POLICY batches_select ON import_batches
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY batches_insert ON import_batches
  FOR INSERT TO authenticated
  WITH CHECK (true);

CREATE POLICY batches_update ON import_batches
  FOR UPDATE TO authenticated
  USING (true);

-- Marketing actions: all authenticated can read/insert
CREATE POLICY marketing_select ON marketing_actions
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY marketing_insert ON marketing_actions
  FOR INSERT TO authenticated
  WITH CHECK (true);

-- Routing rules: all can read, admins can write
CREATE POLICY routing_select ON routing_rules
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY routing_admin_insert ON routing_rules
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.clerk_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY routing_admin_update ON routing_rules
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.clerk_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY routing_admin_delete ON routing_rules
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.clerk_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

-- Score history: all authenticated can read/insert
CREATE POLICY score_history_select ON score_history
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY score_history_insert ON score_history
  FOR INSERT TO authenticated
  WITH CHECK (true);

-- Service role policies (for API routes using service_role key)
-- These allow full access when using the service role
CREATE POLICY agents_service ON agents FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY contacts_service ON contacts FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY ingestion_service ON ingestion_log FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY batches_service ON import_batches FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY marketing_service ON marketing_actions FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY routing_service ON routing_rules FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY score_history_service ON score_history FOR ALL TO service_role USING (true) WITH CHECK (true);
