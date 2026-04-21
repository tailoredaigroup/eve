-- Event Hooks System: Audit log table for hook events
-- Separate from existing audit_log (which tracks user CRUD actions)

CREATE TABLE IF NOT EXISTS audit_hooks_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  payload JSONB DEFAULT '{}',
  actor_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for common queries
CREATE INDEX idx_audit_hooks_log_event_type ON audit_hooks_log(event_type);
CREATE INDEX idx_audit_hooks_log_created_at ON audit_hooks_log(created_at);
CREATE INDEX idx_audit_hooks_log_actor_id ON audit_hooks_log(actor_id) WHERE actor_id IS NOT NULL;

-- RLS
ALTER TABLE audit_hooks_log ENABLE ROW LEVEL SECURITY;

-- Service role bypass
CREATE POLICY "Service role full access on audit_hooks_log"
  ON audit_hooks_log
  FOR ALL
  USING (auth.role() = 'service_role');

-- Admins can read all audit entries
CREATE POLICY "Admins can read audit_hooks_log"
  ON audit_hooks_log
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM agents
      WHERE agents.auth_user_id = auth.uid()
      AND agents.role = 'admin'
    )
  );

-- Feature flag row (uses existing pattern if a feature_flags table exists, otherwise app-level)
COMMENT ON TABLE audit_hooks_log IS 'feature_flag: event_hooks';
