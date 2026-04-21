-- Seed Data
-- Original NCC version also seeded specific NCC staff members.
-- Those INSERTs have been removed for the EVE clone. Create EVE's
-- initial agents via the signup flow or via a new seed block once
-- EVE's ICP is defined.

-- Default routing rules (7 pre-built).
-- NOTE: these rules use NCC real-estate lead-scoring conventions
-- (lead_temperature, expired_listing tags, equity_percentage, etc.).
-- Phase 1 vocab swap will rewrite these for EVE's home-services ICP.
INSERT INTO routing_rules (name, description, priority, is_active, conditions, channel, delay_hours) VALUES
  (
    'Hot Lead Alert',
    'Immediately notify assigned agent via SMS when a hot lead appears',
    100, true,
    '{"logic":"AND","conditions":[{"field":"lead_temperature","operator":"equals","value":"hot"}]}',
    'sms', 0
  ),
  (
    'Warm Lead Email Nurture',
    'Add warm leads with valid email to nurture campaign',
    80, true,
    '{"logic":"AND","conditions":[{"field":"lead_temperature","operator":"equals","value":"warm"},{"field":"email_opted_in","operator":"equals","value":true}]}',
    'email', 24
  ),
  (
    'High Equity Postcard',
    'Postcard campaign for high equity + long ownership contacts',
    60, true,
    '{"logic":"AND","conditions":[{"field":"equity_percentage","operator":"greater_than_or_equal","value":50},{"field":"years_owned","operator":"greater_than_or_equal","value":7},{"field":"mail_opted_in","operator":"equals","value":true}]}',
    'postcard', 0
  ),
  (
    'Expired Listing Outreach',
    'Email outreach to contacts tagged as expired listing',
    75, true,
    '{"logic":"AND","conditions":[{"field":"tags","operator":"contains","value":"expired_listing"},{"field":"email_opted_in","operator":"equals","value":true}]}',
    'email', 0
  ),
  (
    'Dashboard Viewer Follow-Up',
    'Follow-up email for contacts who recently viewed their home dashboard',
    70, true,
    '{"logic":"AND","conditions":[{"field":"tags","operator":"contains","value":"dashboard_viewer"},{"field":"lead_temperature","operator":"not_equals","value":"cold"}]}',
    'email', 48
  ),
  (
    'Form Abandoner Nudge',
    'Nudge email for contacts who abandoned a form submission',
    65, true,
    '{"logic":"AND","conditions":[{"field":"tags","operator":"contains","value":"form_abandoned"}]}',
    'email', 48
  ),
  (
    'Cold Reactivation',
    'Reactivation email campaign for cold leads who still have valid email',
    30, true,
    '{"logic":"AND","conditions":[{"field":"lead_temperature","operator":"equals","value":"cold"},{"field":"email_opted_in","operator":"equals","value":true}]}',
    'email', 0
  )
ON CONFLICT DO NOTHING;
