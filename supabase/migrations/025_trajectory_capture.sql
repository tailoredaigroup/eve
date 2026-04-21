-- Trajectory Capture: Record Nat workflow steps

CREATE TABLE IF NOT EXISTS trajectories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id),
  contact_id UUID REFERENCES contacts(id),
  steps JSONB NOT NULL DEFAULT '[]',
  step_count INT GENERATED ALWAYS AS (jsonb_array_length(steps)) STORED,
  skill_candidate BOOLEAN NOT NULL DEFAULT false,
  duration_ms INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_trajectories_agent_id ON trajectories(agent_id);
CREATE INDEX idx_trajectories_created_at ON trajectories(created_at);
CREATE INDEX idx_trajectories_skill_candidate ON trajectories(skill_candidate)
  WHERE skill_candidate = true;

-- RLS
ALTER TABLE trajectories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access on trajectories"
  ON trajectories FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Agents can read own trajectories"
  ON trajectories FOR SELECT
  USING (
    agent_id = (SELECT id FROM agents WHERE auth_user_id = auth.uid() LIMIT 1)
  );

CREATE POLICY "Admins can read all trajectories"
  ON trajectories FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM agents WHERE agents.auth_user_id = auth.uid() AND agents.role = 'admin'
    )
  );

COMMENT ON TABLE trajectories IS 'feature_flag: trajectory_capture';
