-- Migration 005: Daily Action Queue
-- The overnight batch processor generates prioritized actions for each agent

CREATE TABLE daily_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id),
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL CHECK (action_type IN ('email', 'text', 'call', 'postcard')),
  priority TEXT NOT NULL CHECK (priority IN ('urgent', 'routine')) DEFAULT 'routine',
  trigger_reason TEXT NOT NULL,
  context_summary TEXT NOT NULL,
  message_subject TEXT,
  message_body TEXT NOT NULL,
  message_tone TEXT NOT NULL CHECK (message_tone IN ('professional', 'friendly', 'urgent')) DEFAULT 'professional',
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'sent', 'skipped', 'failed')) DEFAULT 'pending',
  skip_reason TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  batch_date DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE INDEX idx_daily_actions_queue ON daily_actions(agent_id, status, batch_date);
CREATE INDEX idx_daily_actions_contact ON daily_actions(contact_id);
CREATE INDEX idx_daily_actions_date ON daily_actions(batch_date DESC);

ALTER TABLE daily_actions ENABLE ROW LEVEL SECURITY;

-- Agents can only see their own actions
CREATE POLICY daily_actions_select ON daily_actions
  FOR SELECT TO authenticated
  USING (
    agent_id IN (
      SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
    )
  );

CREATE POLICY daily_actions_update ON daily_actions
  FOR UPDATE TO authenticated
  USING (
    agent_id IN (
      SELECT id FROM agents WHERE auth_user_id = auth.uid()::text
    )
  );

-- Service role full access (batch processor + API routes)
CREATE POLICY daily_actions_service ON daily_actions
  FOR ALL TO service_role USING (true) WITH CHECK (true);
