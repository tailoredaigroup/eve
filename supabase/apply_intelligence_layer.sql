-- ================================================================
-- NCC Clearinghouse: Intelligence Layer — Combined Migrations 007-012
-- Paste into Supabase SQL Editor and run once.
-- Safe to run: uses IF NOT EXISTS / OR REPLACE where possible.
-- ================================================================

BEGIN;

-- ============================================================
-- 007: contact_events
-- ============================================================

CREATE TABLE IF NOT EXISTS contact_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  field_name TEXT,
  old_value JSONB,
  new_value JSONB,
  metadata JSONB DEFAULT '{}',
  actor_type TEXT NOT NULL DEFAULT 'system',
  actor_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contact_events_contact ON contact_events(contact_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_events_type ON contact_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_events_actor ON contact_events(actor_id, created_at DESC);

ALTER TABLE contact_events ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'contact_events' AND policyname = 'service_role_all_events') THEN
    CREATE POLICY "service_role_all_events" ON contact_events
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'contact_events' AND policyname = 'admin_all_events') THEN
    CREATE POLICY "admin_all_events" ON contact_events
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM agents a
          WHERE a.auth_user_id = auth.uid()::text
          AND a.role = 'admin'
        )
      );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'contact_events' AND policyname = 'agent_own_contact_events') THEN
    CREATE POLICY "agent_own_contact_events" ON contact_events
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM contacts c
          WHERE c.id = contact_events.contact_id
          AND c.assigned_agent_id::text = (
            SELECT a.id::text FROM agents a WHERE a.auth_user_id = auth.uid()::text
          )
        )
      );
  END IF;
END $$;

-- ============================================================
-- 008: context_notes
-- ============================================================

CREATE TABLE IF NOT EXISTS context_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('contact', 'agent')),
  entity_id UUID NOT NULL,
  note TEXT NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_by UUID NOT NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_context_notes_entity ON context_notes(entity_type, entity_id, is_active);
CREATE INDEX IF NOT EXISTS idx_context_notes_expires ON context_notes(expires_at) WHERE expires_at IS NOT NULL AND is_active = TRUE;

ALTER TABLE context_notes ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'context_notes' AND policyname = 'service_role_all_context_notes') THEN
    CREATE POLICY "service_role_all_context_notes" ON context_notes
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'context_notes' AND policyname = 'admin_all_context_notes') THEN
    CREATE POLICY "admin_all_context_notes" ON context_notes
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
  END IF;
END $$;

DROP TRIGGER IF EXISTS update_context_notes_updated_at ON context_notes;
CREATE TRIGGER update_context_notes_updated_at
  BEFORE UPDATE ON context_notes
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- 009: Trigger with note support (replaces 007 trigger)
-- ============================================================

CREATE OR REPLACE FUNCTION fn_capture_contact_changes()
RETURNS TRIGGER AS $$
DECLARE
  col TEXT;
  old_val JSONB;
  new_val JSONB;
  actor TEXT;
  ev_type TEXT;
  note_text TEXT;
  meta JSONB;
BEGIN
  actor := coalesce(current_setting('app.current_user_id', true), 'system');
  note_text := nullif(current_setting('app.current_note', true), '');

  FOREACH col IN ARRAY ARRAY[
    'lead_stage', 'lead_temperature', 'ncc_composite_score',
    'assigned_agent_id', 'tags', 'segments',
    'email', 'phone', 'first_name', 'last_name',
    'street_address', 'city', 'state', 'zip',
    'community', 'original_source', 'fello_lead_score',
    'fello_propensity_score', 'property_value', 'equity_percentage',
    'email_opted_in', 'sms_opted_in', 'mail_opted_in',
    'last_agent_contact', 'total_interactions'
  ] LOOP
    meta := '{}'::jsonb;
    IF col = 'last_agent_contact' AND note_text IS NOT NULL THEN
      meta := jsonb_build_object('note', note_text);
    END IF;

    IF TG_OP = 'INSERT' THEN
      new_val := to_jsonb(row_to_json(NEW)->>col);
      IF new_val IS NOT NULL AND new_val != 'null'::jsonb THEN
        ev_type := CASE col
          WHEN 'lead_stage' THEN 'stage_change'
          WHEN 'lead_temperature' THEN 'temperature_change'
          WHEN 'ncc_composite_score' THEN 'score_change'
          WHEN 'assigned_agent_id' THEN 'assignment_change'
          WHEN 'tags' THEN 'tag_change'
          WHEN 'last_agent_contact' THEN 'agent_contact'
          WHEN 'total_interactions' THEN 'field_change'
          ELSE 'field_change'
        END;

        INSERT INTO contact_events (
          contact_id, event_type, field_name,
          old_value, new_value, metadata,
          actor_type, actor_id
        ) VALUES (
          NEW.id, ev_type, col,
          NULL, new_val, meta,
          CASE WHEN actor = 'system' THEN 'system' ELSE 'agent' END,
          actor
        );
      END IF;

    ELSIF TG_OP = 'UPDATE' THEN
      old_val := to_jsonb(row_to_json(OLD)->>col);
      new_val := to_jsonb(row_to_json(NEW)->>col);

      IF old_val IS DISTINCT FROM new_val THEN
        ev_type := CASE col
          WHEN 'lead_stage' THEN 'stage_change'
          WHEN 'lead_temperature' THEN 'temperature_change'
          WHEN 'ncc_composite_score' THEN 'score_change'
          WHEN 'assigned_agent_id' THEN 'assignment_change'
          WHEN 'tags' THEN 'tag_change'
          WHEN 'last_agent_contact' THEN 'agent_contact'
          WHEN 'total_interactions' THEN 'field_change'
          ELSE 'field_change'
        END;

        INSERT INTO contact_events (
          contact_id, event_type, field_name,
          old_value, new_value, metadata,
          actor_type, actor_id
        ) VALUES (
          NEW.id, ev_type, col,
          old_val, new_val, meta,
          CASE WHEN actor = 'system' THEN 'system' ELSE 'agent' END,
          actor
        );
      END IF;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create triggers (drop first to avoid duplicates)
DROP TRIGGER IF EXISTS trg_contact_changes ON contacts;
CREATE TRIGGER trg_contact_changes
  AFTER UPDATE ON contacts
  FOR EACH ROW
  EXECUTE FUNCTION fn_capture_contact_changes();

DROP TRIGGER IF EXISTS trg_contact_insert ON contacts;
CREATE TRIGGER trg_contact_insert
  AFTER INSERT ON contacts
  FOR EACH ROW
  EXECUTE FUNCTION fn_capture_contact_changes();

-- ============================================================
-- 010: staleness_config, contact_intelligence, job_runs
-- ============================================================

CREATE TABLE IF NOT EXISTS staleness_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_temperature TEXT NOT NULL UNIQUE,
  stale_days INTEGER NOT NULL,
  escalation_days INTEGER NOT NULL DEFAULT 2,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE staleness_config ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'staleness_config' AND policyname = 'service_role_all_staleness') THEN
    CREATE POLICY "service_role_all_staleness" ON staleness_config
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'staleness_config' AND policyname = 'authenticated_read_staleness') THEN
    CREATE POLICY "authenticated_read_staleness" ON staleness_config
      FOR SELECT TO authenticated
      USING (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'staleness_config' AND policyname = 'admin_write_staleness') THEN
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
  END IF;
END $$;

-- Seed staleness defaults (skip if already seeded)
INSERT INTO staleness_config (lead_temperature, stale_days, escalation_days) VALUES
  ('hot', 3, 1),
  ('warm', 7, 2),
  ('cool', 14, 3),
  ('cold', 30, 7),
  ('dead', 90, 14)
ON CONFLICT (lead_temperature) DO NOTHING;

DROP TRIGGER IF EXISTS update_staleness_config_updated_at ON staleness_config;
CREATE TRIGGER update_staleness_config_updated_at
  BEFORE UPDATE ON staleness_config
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- contact_intelligence

CREATE TABLE IF NOT EXISTS contact_intelligence (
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

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'contact_intelligence' AND policyname = 'service_role_all_intelligence') THEN
    CREATE POLICY "service_role_all_intelligence" ON contact_intelligence
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'contact_intelligence' AND policyname = 'admin_all_intelligence') THEN
    CREATE POLICY "admin_all_intelligence" ON contact_intelligence
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM agents a
          WHERE a.auth_user_id = auth.uid()::text
          AND a.role = 'admin'
        )
      );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'contact_intelligence' AND policyname = 'agent_own_intelligence') THEN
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
  END IF;
END $$;

-- job_runs

CREATE TABLE IF NOT EXISTS job_runs (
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

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'job_runs' AND policyname = 'service_role_all_job_runs') THEN
    CREATE POLICY "service_role_all_job_runs" ON job_runs
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'job_runs' AND policyname = 'admin_read_job_runs') THEN
    CREATE POLICY "admin_read_job_runs" ON job_runs
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM agents a
          WHERE a.auth_user_id = auth.uid()::text
          AND a.role = 'admin'
        )
      );
  END IF;
END $$;

-- ============================================================
-- 011: alert_events, user_alert_preferences
-- ============================================================

CREATE TABLE IF NOT EXISTS alert_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES contacts(id),
  alert_type TEXT NOT NULL CHECK (alert_type IN ('hot_lead', 'stale_lead', 'score_spike', 'unassigned_hot')),
  recipient_id UUID NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'slack')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'dismissed')),
  dedup_key TEXT NOT NULL UNIQUE,
  message TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alert_events_status ON alert_events(status, created_at);
CREATE INDEX IF NOT EXISTS idx_alert_events_recipient ON alert_events(recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alert_events_contact ON alert_events(contact_id, alert_type, created_at DESC);

ALTER TABLE alert_events ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'alert_events' AND policyname = 'service_role_all_alerts') THEN
    CREATE POLICY "service_role_all_alerts" ON alert_events
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'alert_events' AND policyname = 'user_own_alerts') THEN
    CREATE POLICY "user_own_alerts" ON alert_events
      FOR SELECT TO authenticated
      USING (
        recipient_id IN (
          SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
        )
      );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'alert_events' AND policyname = 'admin_all_alerts') THEN
    CREATE POLICY "admin_all_alerts" ON alert_events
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
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'alert_events' AND policyname = 'user_dismiss_own_alerts') THEN
    CREATE POLICY "user_dismiss_own_alerts" ON alert_events
      FOR UPDATE TO authenticated
      USING (
        recipient_id IN (
          SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
        )
      )
      WITH CHECK (
        recipient_id IN (
          SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
        )
      );
  END IF;
END $$;

-- user_alert_preferences

CREATE TABLE IF NOT EXISTS user_alert_preferences (
  user_id UUID PRIMARY KEY,
  email_enabled BOOLEAN DEFAULT TRUE,
  slack_enabled BOOLEAN DEFAULT FALSE,
  slack_webhook_url TEXT,
  alert_types JSONB DEFAULT '["hot_lead", "stale_lead", "score_spike", "unassigned_hot"]',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE user_alert_preferences ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'user_alert_preferences' AND policyname = 'service_role_all_prefs') THEN
    CREATE POLICY "service_role_all_prefs" ON user_alert_preferences
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'user_alert_preferences' AND policyname = 'user_own_prefs') THEN
    CREATE POLICY "user_own_prefs" ON user_alert_preferences
      FOR ALL TO authenticated
      USING (
        user_id IN (
          SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
        )
      )
      WITH CHECK (
        user_id IN (
          SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
        )
      );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'user_alert_preferences' AND policyname = 'admin_read_all_prefs') THEN
    CREATE POLICY "admin_read_all_prefs" ON user_alert_preferences
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM agents a
          WHERE a.auth_user_id = auth.uid()::text
          AND a.role = 'admin'
        )
      );
  END IF;
END $$;

DROP TRIGGER IF EXISTS update_alert_prefs_updated_at ON user_alert_preferences;
CREATE TRIGGER update_alert_prefs_updated_at
  BEFORE UPDATE ON user_alert_preferences
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- 012: weekly_digests
-- ============================================================

CREATE TABLE IF NOT EXISTS weekly_digests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start DATE NOT NULL UNIQUE,
  content TEXT NOT NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE weekly_digests ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'weekly_digests' AND policyname = 'service_role_all_digests') THEN
    CREATE POLICY "service_role_all_digests" ON weekly_digests
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'weekly_digests' AND policyname = 'admin_read_digests') THEN
    CREATE POLICY "admin_read_digests" ON weekly_digests
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM agents a
          WHERE a.auth_user_id = auth.uid()::text
          AND a.role = 'admin'
        )
      );
  END IF;
END $$;

COMMIT;