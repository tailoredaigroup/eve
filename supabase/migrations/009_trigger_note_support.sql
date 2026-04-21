-- Migration 009: Add note support to contact event trigger (Slice 1)
-- The trigger reads app.current_note session variable and includes it in event metadata.
-- Also adds 'last_agent_contact' and 'total_interactions' to tracked fields,
-- and maps last_agent_contact changes to 'agent_contact' event type.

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
  -- Get actor from session variable (set by API layer before each mutation)
  actor := coalesce(current_setting('app.current_user_id', true), 'system');
  -- Get optional note from session variable
  note_text := nullif(current_setting('app.current_note', true), '');

  -- Compare each tracked column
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
    -- Build metadata (include note only for last_agent_contact events)
    meta := '{}'::jsonb;
    IF col = 'last_agent_contact' AND note_text IS NOT NULL THEN
      meta := jsonb_build_object('note', note_text);
    END IF;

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
