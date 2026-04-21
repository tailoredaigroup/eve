-- Personality Layer: Per-agent Nat personality configuration

CREATE TABLE IF NOT EXISTS agent_personality (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id) UNIQUE,
  voice_description TEXT CHECK (length(voice_description) <= 500),
  communication_style TEXT CHECK (length(communication_style) <= 300),
  forbidden_patterns TEXT[] DEFAULT '{}',
  required_patterns TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_agent_personality_agent_id ON agent_personality(agent_id);

CREATE TRIGGER trg_agent_personality_updated_at
  BEFORE UPDATE ON agent_personality
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- RLS
ALTER TABLE agent_personality ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access on agent_personality"
  ON agent_personality FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Agents can read own personality"
  ON agent_personality FOR SELECT
  USING (
    agent_id = (SELECT id FROM agents WHERE auth_user_id = auth.uid() LIMIT 1)
  );

CREATE POLICY "Agents can update own personality"
  ON agent_personality FOR UPDATE
  USING (
    agent_id = (SELECT id FROM agents WHERE auth_user_id = auth.uid() LIMIT 1)
  );

CREATE POLICY "Admins can read all personalities"
  ON agent_personality FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM agents WHERE agents.auth_user_id = auth.uid() AND agents.role = 'admin'
    )
  );

COMMENT ON TABLE agent_personality IS 'feature_flag: personality_layer';
