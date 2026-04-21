-- Migration 007: Contact Events (Event System Foundation - Slice 0)
-- Every contact mutation is captured as a timestamped event via PostgreSQL triggers.
-- Application code NEVER writes events directly.

-- ============================================================
-- Table: contact_events
-- ============================================================

CREATE TABLE contact_events (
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

-- ============================================================
-- Indexes
-- ============================================================

CREATE INDEX idx_contact_events_contact ON contact_events(contact_id, created_at DESC);
CREATE INDEX idx_contact_events_type ON contact_events(event_type, created_at DESC);
CREATE INDEX idx_contact_events_actor ON contact_events(actor_id, created_at DESC);

-- ============================================================
-- Row Level Security
-- ============================================================

ALTER TABLE contact_events ENABLE ROW LEVEL SECURITY;

-- Service role bypasses RLS
CREATE POLICY "service_role_all_events" ON contact_events
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- Admin sees all events
CREATE POLICY "admin_all_events" ON contact_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

-- Agents see events for contacts assigned to them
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

-- ============================================================
-- Trigger function: capture contact changes
-- One event per changed field, not one event per PATCH.
-- Actor from session variable set by API layer.
-- ============================================================

CREATE OR REPLACE FUNCTION fn_capture_contact_changes()
RETURNS TRIGGER AS $$
DECLARE
  col TEXT;
  old_val JSONB;
  new_val JSONB;
  actor TEXT;
  ev_type TEXT;
BEGIN
  -- Get actor from session variable (set by API layer before each mutation)
  actor := coalesce(current_setting('app.current_user_id', true), 'system');

  -- Compare each tracked column
  FOREACH col IN ARRAY ARRAY[
    'lead_stage', 'lead_temperature', 'ncc_composite_score',
    'assigned_agent_id', 'tags', 'segments',
    'email', 'phone', 'first_name', 'last_name',
    'street_address', 'city', 'state', 'zip',
    'community', 'original_source', 'fello_lead_score',
    'fello_propensity_score', 'property_value', 'equity_percentage',
    'email_opted_in', 'sms_opted_in', 'mail_opted_in'
  ] LOOP
    -- For INSERT triggers, OLD is NULL so treat all fields as changed from NULL
    IF TG_OP = 'INSERT' THEN
      new_val := to_jsonb(row_to_json(NEW)->>col);
      -- Only record non-null values on insert
      IF new_val IS NOT NULL AND new_val != 'null'::jsonb THEN
        ev_type := CASE col
          WHEN 'lead_stage' THEN 'stage_change'
          WHEN 'lead_temperature' THEN 'temperature_change'
          WHEN 'ncc_composite_score' THEN 'score_change'
          WHEN 'assigned_agent_id' THEN 'assignment_change'
          WHEN 'tags' THEN 'tag_change'
          ELSE 'field_change'
        END;

        INSERT INTO contact_events (
          contact_id, event_type, field_name,
          old_value, new_value, actor_type, actor_id
        ) VALUES (
          NEW.id, ev_type, col,
          NULL, new_val,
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
          ELSE 'field_change'
        END;

        INSERT INTO contact_events (
          contact_id, event_type, field_name,
          old_value, new_value, actor_type, actor_id
        ) VALUES (
          NEW.id, ev_type, col,
          old_val, new_val,
          CASE WHEN actor = 'system' THEN 'system' ELSE 'agent' END,
          actor
        );
      END IF;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- Triggers on contacts table
-- ============================================================

CREATE TRIGGER trg_contact_changes
  AFTER UPDATE ON contacts
  FOR EACH ROW
  EXECUTE FUNCTION fn_capture_contact_changes();

CREATE TRIGGER trg_contact_insert
  AFTER INSERT ON contacts
  FOR EACH ROW
  EXECUTE FUNCTION fn_capture_contact_changes();
