-- Boot Automation: Per-agent morning startup config and results

CREATE TABLE IF NOT EXISTS org_boot_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id),
  boot_time TIME NOT NULL DEFAULT '07:00',
  enabled BOOLEAN NOT NULL DEFAULT true,
  steps JSONB NOT NULL DEFAULT '["health_check","overnight_alerts","briefing_generation","memory_status"]',
  last_boot_at TIMESTAMPTZ,
  last_boot_result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_org_boot_config_agent UNIQUE (agent_id)
);

CREATE INDEX idx_org_boot_config_agent_id ON org_boot_config(agent_id);

-- Updated_at trigger
CREATE TRIGGER trg_org_boot_config_updated_at
  BEFORE UPDATE ON org_boot_config
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- RLS
ALTER TABLE org_boot_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access on org_boot_config"
  ON org_boot_config FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Agents can read own boot config"
  ON org_boot_config FOR SELECT
  USING (
    agent_id = (SELECT id FROM agents WHERE auth_user_id = auth.uid() LIMIT 1)
  );

CREATE POLICY "Agents can update own boot config"
  ON org_boot_config FOR UPDATE
  USING (
    agent_id = (SELECT id FROM agents WHERE auth_user_id = auth.uid() LIMIT 1)
  );

CREATE POLICY "Admins can read all boot configs"
  ON org_boot_config FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM agents WHERE agents.auth_user_id = auth.uid() AND agents.role = 'admin'
    )
  );

COMMENT ON TABLE org_boot_config IS 'feature_flag: boot_automation';
