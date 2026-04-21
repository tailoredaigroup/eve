-- Migration 011: Alert System (Slice 3)
-- Proactive alerts for hot leads, stale leads, score spikes, unassigned hot leads.
-- Email + Slack delivery. Dedup via unique constraint on dedup_key.

-- ============================================================
-- Table: alert_events
-- ============================================================

CREATE TABLE alert_events (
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

CREATE INDEX idx_alert_events_status ON alert_events(status, created_at);
CREATE INDEX idx_alert_events_recipient ON alert_events(recipient_id, created_at DESC);
CREATE INDEX idx_alert_events_contact ON alert_events(contact_id, alert_type, created_at DESC);

ALTER TABLE alert_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_all_alerts" ON alert_events
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- Users see their own alerts
CREATE POLICY "user_own_alerts" ON alert_events
  FOR SELECT TO authenticated
  USING (
    recipient_id IN (
      SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
    )
  );

-- Admin sees all alerts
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

-- Users can dismiss own alerts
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

-- ============================================================
-- Table: user_alert_preferences
-- ============================================================

CREATE TABLE user_alert_preferences (
  user_id UUID PRIMARY KEY,
  email_enabled BOOLEAN DEFAULT TRUE,
  slack_enabled BOOLEAN DEFAULT FALSE,
  slack_webhook_url TEXT,
  alert_types JSONB DEFAULT '["hot_lead", "stale_lead", "score_spike", "unassigned_hot"]',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE user_alert_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_all_prefs" ON user_alert_preferences
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- Users can read/write own preferences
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

-- Admin can read all preferences
CREATE POLICY "admin_read_all_prefs" ON user_alert_preferences
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE TRIGGER update_alert_prefs_updated_at
  BEFORE UPDATE ON user_alert_preferences
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();
