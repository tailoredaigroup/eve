-- Migration 012: Weekly Digests (Slice 6)
-- Auto-generated ownership digest, saved for in-app display.

CREATE TABLE weekly_digests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start DATE NOT NULL UNIQUE,
  content TEXT NOT NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE weekly_digests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_all_digests" ON weekly_digests
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- Admin can read digests
CREATE POLICY "admin_read_digests" ON weekly_digests
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );
