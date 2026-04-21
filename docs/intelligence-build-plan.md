# NCC Clearinghouse Intelligence Layer — Build Plan

## Slice-by-slice execution. Each slice is a vertical feature from DB to UI.
## Dependencies flow forward only. Each slice independently testable.

---

## Slice 0: Event System Foundation

**Goal:** Every contact mutation is automatically captured as a timestamped event via PostgreSQL triggers. No application code writes events.

**Schema:**
```sql
-- Migration: create_contact_events_table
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

CREATE INDEX idx_contact_events_contact ON contact_events(contact_id, created_at DESC);
CREATE INDEX idx_contact_events_type ON contact_events(event_type, created_at DESC);
CREATE INDEX idx_contact_events_actor ON contact_events(actor_id, created_at DESC);

ALTER TABLE contact_events ENABLE ROW LEVEL SECURITY;

-- RLS: Ownership (admin) sees all events
CREATE POLICY "admin_all_events" ON contact_events
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM auth.users WHERE id = auth.uid() AND raw_user_meta_data->>'role' = 'admin')
  );

-- RLS: Agents see events for contacts assigned to them
CREATE POLICY "agent_own_contact_events" ON contact_events
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM contacts c
      WHERE c.id = contact_events.contact_id
      AND c.assigned_agent_id = auth.uid()
    )
  );

-- PostgreSQL trigger function
CREATE OR REPLACE FUNCTION fn_capture_contact_changes()
RETURNS TRIGGER AS $$
DECLARE
  col TEXT;
  old_val JSONB;
  new_val JSONB;
  actor TEXT;
BEGIN
  -- Get actor from session variable (set by API layer)
  actor := coalesce(current_setting('app.current_user_id', true), 'system');

  -- Compare each tracked column
  FOREACH col IN ARRAY ARRAY[
    'lead_stage', 'lead_temperature', 'ncc_composite_score',
    'assigned_agent_id', 'tags', 'segments',
    'email', 'phone', 'first_name', 'last_name',
    'address', 'city', 'state', 'zip',
    'community_name', 'source', 'fello_lead_score',
    'fello_propensity_score', 'property_value', 'equity_percentage',
    'email_opted_in', 'sms_opted_in', 'mail_opted_in'
  ] LOOP
    old_val := to_jsonb(row_to_json(OLD)->>col);
    new_val := to_jsonb(row_to_json(NEW)->>col);

    IF old_val IS DISTINCT FROM new_val THEN
      INSERT INTO contact_events (
        contact_id, event_type, field_name,
        old_value, new_value, actor_type, actor_id
      ) VALUES (
        NEW.id,
        CASE col
          WHEN 'lead_stage' THEN 'stage_change'
          WHEN 'lead_temperature' THEN 'temperature_change'
          WHEN 'ncc_composite_score' THEN 'score_change'
          WHEN 'assigned_agent_id' THEN 'assignment_change'
          WHEN 'tags' THEN 'tag_change'
          ELSE 'field_change'
        END,
        col, old_val, new_val,
        'agent', actor
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_contact_changes
  AFTER UPDATE ON contacts
  FOR EACH ROW
  EXECUTE FUNCTION fn_capture_contact_changes();
```

**API Changes:**
- Before every Supabase call that mutates contacts, set the session variable:
  ```typescript
  await supabase.rpc('set_config', { setting: 'app.current_user_id', value: userId });
  ```
  Or use Supabase's `auth.uid()` if the request is authenticated.

**Tests (minimum 15):**
- Updating lead_stage creates a stage_change event with correct old/new values
- Updating lead_temperature creates a temperature_change event
- Updating ncc_composite_score creates a score_change event
- Updating assigned_agent_id creates an assignment_change event
- Updating tags creates a tag_change event
- Updating multiple fields in one PATCH creates one event per field
- Events have correct actor_id when user is authenticated
- Events default to actor_type 'system' when no user context
- RLS: admin can read all events
- RLS: agent can only read events for their assigned contacts
- RLS: agent cannot read events for contacts assigned to others
- Bulk update creates events for each contact
- Import creates events for newly created contacts (INSERT trigger needed too)
- Event created_at is populated automatically
- No events created when no fields actually changed (same value PATCH)

**Definition of Done:**
- All tests pass
- TypeScript compiles clean
- Manually verify: PATCH a contact via API, check contact_events table has the event
- No application code writes to contact_events directly

---

## Slice 1: Agent Interaction Notes + Context Notes

**Goal:** Agents can log contacts with notes. Ownership can flag organizational context. Both feed the event stream.

**Schema:**
```sql
-- Migration: add_context_notes_table
CREATE TABLE context_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('contact', 'agent')),
  entity_id UUID NOT NULL,
  note TEXT NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_by UUID NOT NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_context_notes_entity ON context_notes(entity_type, entity_id, is_active);

ALTER TABLE context_notes ENABLE ROW LEVEL SECURITY;

-- Only admin can create/read context notes
CREATE POLICY "admin_context_notes" ON context_notes
  FOR ALL USING (
    EXISTS (SELECT 1 FROM auth.users WHERE id = auth.uid() AND raw_user_meta_data->>'role' = 'admin')
  );
```

**API Changes:**
- Update POST /api/contacts/[id]/log-contact (or equivalent) to accept optional `note` TEXT field
- When note is provided, store in contact_events metadata: `{ "note": "Not selling, renovating kitchen" }`
- Also update last_agent_contact and increment total_interactions (already working from earlier fix)
- New CRUD endpoints for context_notes: GET, POST, PATCH, DELETE (admin only)

**UI Changes:**
- Contact detail page: "Log Agent Contact" button opens a small modal with optional note textarea instead of just logging a timestamp
- Contact detail page: new "Activity Timeline" section showing recent events with notes
- Contact detail page: if user is admin, show "Context Notes" section with add/edit/deactivate
- Agent scorecard (Slice 4): context notes visible to ownership on agent drill-down

**Tests (minimum 12):**
- Log agent contact with note creates event with note in metadata
- Log agent contact without note still works (note optional)
- Note appears in contact_events query for that contact
- Context note CRUD: create, read, update (deactivate), delete
- Context note with expiration auto-deactivates after expires_at
- Only admin can create context notes (RLS)
- Agent cannot read context notes (RLS)
- Activity timeline displays events in reverse chronological order
- Activity timeline shows notes inline with events
- Bulk log contact (if applicable) creates events for each
- Empty note string treated as no note
- Long notes (1000+ chars) handled correctly

**Definition of Done:**
- All tests pass
- Agent can log a contact with a note, note appears in timeline
- Admin can add context note to a contact or agent
- Context notes with past expires_at show as inactive

---

## Slice 2: Contact Intelligence + Staleness Config

**Goal:** Nightly job computes intelligence summaries for every contact. Stage-aware staleness detection.

**Schema:**
```sql
-- Migration: create_intelligence_tables
CREATE TABLE staleness_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_temperature TEXT NOT NULL UNIQUE,
  stale_days INTEGER NOT NULL,
  escalation_days INTEGER NOT NULL DEFAULT 2,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO staleness_config (lead_temperature, stale_days, escalation_days) VALUES
  ('hot', 3, 1),
  ('warm', 7, 2),
  ('cool', 14, 3),
  ('cold', 30, 7),
  ('dead', 90, 14);

CREATE TABLE contact_intelligence (
  contact_id UUID PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE,
  score_trajectory TEXT CHECK (score_trajectory IN ('rising', 'falling', 'stable')),
  score_30d_delta INTEGER DEFAULT 0,
  last_meaningful_contact_at TIMESTAMPTZ,
  last_contact_note TEXT,
  days_since_contact INTEGER,
  relationship_health TEXT CHECK (relationship_health IN ('strong', 'cooling', 'cold', 'lost')),
  key_events_since_last_contact JSONB DEFAULT '[]',
  needs_attention BOOLEAN DEFAULT FALSE,
  attention_reason TEXT,
  is_stale BOOLEAN DEFAULT FALSE,
  stale_reason TEXT,
  computed_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE contact_intelligence ENABLE ROW LEVEL SECURITY;
-- Same RLS pattern as contact_events (admin all, agent own contacts)

CREATE TABLE job_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_name TEXT NOT NULL,
  run_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed')),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  records_processed INTEGER DEFAULT 0,
  metadata JSONB DEFAULT '{}',
  UNIQUE(job_name, run_date)
);
```

**Computation Logic (nightly job):**
```
For each contact:
  1. Score trajectory: compare current ncc_composite_score vs score from 30 days ago in contact_events
     - Delta > 5: 'rising'
     - Delta < -5: 'falling'
     - Otherwise: 'stable'

  2. Last meaningful contact: most recent contact_event with actor_type='agent' AND metadata->>'note' IS NOT NULL
     - days_since_contact = NOW() - last_meaningful_contact_at

  3. Staleness: look up staleness_config for contact's current lead_temperature
     - is_stale = days_since_contact > stale_days AND no upcoming next step
     - stale_reason = 'No agent contact in {days} days (threshold: {stale_days} for {temperature} leads)'

  4. Relationship health:
     - days_since <= stale_days/2: 'strong'
     - days_since <= stale_days: 'cooling'
     - days_since <= stale_days * 2: 'cold'
     - days_since > stale_days * 2: 'lost'

  5. Key events since last contact: last 5 events after last_meaningful_contact_at

  6. needs_attention = is_stale OR score_trajectory='falling' OR assigned_agent_id IS NULL
```

**API:**
- New endpoint: POST /api/jobs/compute-intelligence (called by Cron Trigger)
- Endpoint checks job_runs for today. If already completed, returns 200 with "already ran"
- GET /api/contacts/[id]/intelligence returns the pre-computed summary

**Tests (minimum 18):**
- Staleness config seeded with correct defaults
- Score trajectory correctly computed as rising/falling/stable
- Last meaningful contact correctly identified (ignores timestamp-only touches)
- Days since contact computed correctly
- Staleness detection uses stage-aware thresholds from config
- Hot lead stale at 3 days
- Warm lead stale at 7 days
- Cold lead stale at 30 days
- Contact with recent agent note is not stale
- Relationship health transitions correctly at threshold boundaries
- Key events correctly limited to 5 most recent
- needs_attention true when stale
- needs_attention true when score falling
- needs_attention true when unassigned
- Job idempotency: running twice on same date produces same results, no errors
- Job writes to job_runs on start, updates on completion
- Intelligence API returns correct pre-computed data
- Empty event history produces sensible defaults (stable, no contact, needs attention)

**Definition of Done:**
- All tests pass
- Run computation job, verify contact_intelligence populated correctly
- Run job twice, verify idempotent
- Verify staleness_config is readable and updateable

---

## Slice 3: Alert System

**Goal:** Proactive alerts for hot leads, stale leads, score spikes, and unassigned hot leads. Email + Slack delivery. Idempotent.

**Schema:**
```sql
-- Migration: create_alert_tables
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

CREATE TABLE user_alert_preferences (
  user_id UUID PRIMARY KEY,
  email_enabled BOOLEAN DEFAULT TRUE,
  slack_enabled BOOLEAN DEFAULT FALSE,
  slack_webhook_url TEXT,
  alert_types JSONB DEFAULT '["hot_lead", "stale_lead", "score_spike", "unassigned_hot"]',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

**Alert Detection Logic (daily job, 6 AM EST):**
```
1. Hot lead alerts:
   - Query contact_events for temperature_change events where new_value = 'hot' in last 24h
   - For each, create alert for assigned agent (or ownership if unassigned)
   - dedup_key = '{contact_id}:hot_lead:{today}'

2. Stale lead alerts:
   - Query contact_intelligence where is_stale = true
   - For each, create alert for assigned agent
   - dedup_key = '{contact_id}:stale_lead:{this_week}' (weekly window, not daily)
   - If alert already exists for this contact and was sent > escalation_days ago with no agent contact since, create escalation alert for ownership

3. Score spike alerts:
   - Query contact_events for score_change events where (new - old) >= 10 in last 7 days
   - dedup_key = '{contact_id}:score_spike:{this_week}'

4. Unassigned hot alerts:
   - Query contacts where lead_temperature = 'hot' AND assigned_agent_id IS NULL
   - dedup_key = '{contact_id}:unassigned_hot:{today}'
```

**Delivery:**
- Read user_alert_preferences for each recipient
- Email: send via Resend (already in stack)
- Slack: POST to user's slack_webhook_url
- Update alert_events status to 'sent' or 'failed'
- Failed alerts retried on next job run (status still 'pending')

**API:**
- POST /api/jobs/check-alerts (called by Cron Trigger)
- GET /api/alerts (list alerts for current user, with filters)
- PATCH /api/alerts/[id] (dismiss an alert)
- CRUD for user_alert_preferences in Settings

**Tests (minimum 20):**
- Hot lead temperature change creates hot_lead alert
- Stale contact (from intelligence) creates stale_lead alert
- Score spike of 10+ creates score_spike alert
- Unassigned hot contact creates unassigned_hot alert
- Dedup key prevents duplicate alerts
- Same alert type for same contact in same window = no duplicate
- Alert for different contacts = separate alerts
- Email delivery called with correct recipient
- Slack delivery posts to correct webhook URL
- Failed delivery sets status to 'failed'
- Retry picks up 'pending' and 'failed' alerts
- Escalation after escalation_days with no agent response
- User with email_enabled=false gets no email
- User with slack_enabled=true gets Slack
- User with both enabled gets both
- Alert preferences CRUD works
- Job idempotency via job_runs
- Dismissed alert not retried
- Alert list endpoint returns only current user's alerts
- Alert list supports filtering by type and status

**Definition of Done:**
- All tests pass
- Create a hot lead, verify alert created and delivered
- Verify dedup prevents second alert same day
- Verify escalation to ownership after threshold

---

## Slice 4: Agent Performance Scorecard

**Goal:** New /dashboard/performance page showing per-agent metrics. Agents see own. Ownership sees all.

**No new schema.** Computed from contact_events and contacts tables.

**Computation Logic:**
```
For each agent:
  1. Response time:
     - Find all contacts assigned to this agent
     - For each, find the assignment_change event (or contact creation)
     - Find the first agent_contact event WITH a note after assignment
     - Average the deltas = response_time_days
     - Separately track "check-ins" (timestamp-only contacts) for ownership view

  2. Conversion rate:
     - Contacts that moved from New -> Engaged -> (Qualified or beyond): positive
     - Contacts that moved to Lost: negative
     - Rate = positive / (positive + negative)

  3. Activity cadence:
     - Count agent_contact events with notes per week, last 4 weeks
     - Average = weekly_meaningful_contacts

  4. Pipeline value:
     - Sum of property_value for all active contacts assigned to agent
     - Active = not Lost, not Dead
```

**API:**
- GET /api/performance (returns all agents for admin, own metrics for agents)
- GET /api/performance/[agentId] (admin only: drill-down with contact list)

**UI:**
- New sidebar item: "Performance" (between Routing and Ask Nat)
- Agent view: card with own 4 metrics, trend sparklines, color-coded
- Ownership view: table of all agents, sortable by any metric, click to drill down
- Drill-down: agent's contact list with last touch date, last note, days since contact
- Color coding: Green (top 33%), Yellow (middle 33%), Red (bottom 33%) relative to team

**Tests (minimum 15):**
- Response time correctly computed from assignment to first noted contact
- Timestamp-only contacts excluded from response time
- Conversion rate correctly computed
- Activity cadence averages last 4 weeks
- Pipeline value sums active contacts only
- Admin sees all agents
- Agent sees only own metrics
- Agent cannot access other agent's drill-down
- Drill-down returns correct contact list for agent
- Color coding boundaries computed correctly
- Agent with no contacts shows zero/N/A, not error
- New agent (no history) handled gracefully
- Sorting by each metric works
- Context notes for agent visible in ownership drill-down
- Performance API returns correct data shape

**Definition of Done:**
- All tests pass
- Ownership can see all agents ranked by response time
- Agent can see own scorecard but not others
- Drill-down shows contact list with notes

---

## Slice 5: Nat Memory (Two-Layer Retrieval + Eval Gates)

**Goal:** Nat answers time-aware questions using pre-computed intelligence (fast) and raw events (when detail needed). Every output passes eval gates.

**No new schema.** Uses contact_intelligence, contact_events, context_notes.

**Updated Nat System Prompt:**
```
You are Natalie (Nat), the AI assistant inside NCC Clearinghouse. You help the NCC team with their contacts, leads, and pipeline.

You have access to:
- Contact intelligence summaries (pre-computed daily: score trajectories, staleness, relationship health)
- Contact event history (detailed timeline of every change)
- Context notes (ownership flags you must check before making recommendations)

Voice rules:
- Short and direct. No filler. No markdown. No em dashes. No asterisks. Plain text only.
- Talk like an experienced realtor. Approachable but honest.
- If you don't know, say so. Never fabricate data.
- Keep answers under 3-4 sentences unless asked for detail.

Data rules:
- Every number you state must come from a query. No estimates, no guesses.
- Before recommending action on an agent, check context_notes for that agent. If flagged (e.g., on leave), exclude from negative commentary and say why.
- Before recommending action on a contact, check context_notes for that contact. If flagged (e.g., deprioritized), mention the flag.
- Match confidence to data volume:
  - Under 30 days of data: use "early signal" language ("It looks like...", "Early signs suggest...")
  - 30-90 days: use "emerging pattern" language ("Over the past month...", "A pattern is forming...")
  - 90+ days: full confidence language ("Consistently...", "The data shows...")
```

**New Nat Tools (function calling):**
- `get_contact_intelligence(contact_id)` — returns pre-computed summary
- `get_contact_events(contact_id, since_date, limit)` — returns recent events
- `get_stale_contacts()` — returns contacts where is_stale = true
- `get_heating_contacts()` — returns contacts where score_trajectory = 'rising'
- `get_agent_performance(agent_id?)` — returns scorecard metrics
- `get_context_notes(entity_type, entity_id)` — returns active notes
- `search_contacts(query)` — existing, enhanced with intelligence data

**Eval Gate Implementation:**
```typescript
// After Nat generates a response, before displaying:
async function evalNatResponse(response: string, queriedData: any[]): EvalResult {
  // Gate 1: Numerical verification
  const numbers = extractNumbers(response);
  for (const num of numbers) {
    if (!queriedData.some(d => containsNumber(d, num))) {
      return { pass: false, reason: `Number ${num} not found in queried data` };
    }
  }

  // Gate 2: Confidence calibration
  const dataAge = getOldestDataPoint(queriedData);
  if (dataAge < 30 && containsConfidentLanguage(response)) {
    return { pass: false, reason: 'Confident language with < 30 days of data' };
  }

  // Gate 3: Context notes check
  const mentionedEntities = extractEntities(response);
  for (const entity of mentionedEntities) {
    const notes = await getContextNotes(entity.type, entity.id);
    if (notes.length > 0 && !response.includes(notes[0].note.substring(0, 20))) {
      return { pass: false, reason: `Context note exists for ${entity.id} but not referenced` };
    }
  }

  return { pass: true };
}
```

**Tests (minimum 15):**
- Nat reads from contact_intelligence for general questions
- Nat queries contact_events for specific contact detail
- Numerical verification catches fabricated numbers
- Confidence calibration enforces "early signal" language for < 30 days
- Context note for agent on leave prevents negative recommendation
- Context note for deprioritized contact mentioned in response
- "Who should I call first?" uses intelligence + staleness + trajectory
- "What changed with [contact]?" reads event history
- "How is [agent] doing?" reads performance metrics
- Nat handles empty data gracefully ("Not enough data yet")
- Nat never outputs markdown formatting
- Nat never uses em dashes
- Token usage logged per query
- Rate limiting applied per user
- Eval gate blocks response with unverified number

**Definition of Done:**
- All tests pass
- Ask Nat "who's heating up?" and get accurate, concise answer
- Ask Nat about a flagged agent and see context note referenced
- Verify no markdown in any response

---

## Slice 6: Weekly Ownership Digest

**Goal:** Auto-generated digest emailed to ownership every Monday at 7 AM EST. Fact-checked. Confidence-calibrated.

**Digest Template:**
```
NCC Clearinghouse Weekly Digest — [Week of Date]

NEW THIS WEEK
- [N] new hot leads: [names]
- [N] new contacts imported
- Pipeline value: $[X] ([+/-]$[Y] from last week)

NEEDS ATTENTION
- [N] stale leads: [breakdown by agent]
- [N] unacted alerts from this week
- [context notes that affected this report]

AGENT PERFORMANCE
- [Top performer]: [key metric improvement]
- [Needs coaching]: [key metric decline or inactivity]
- [Any agent with 5+ uncontacted leads]

SOURCES
- Top source: [name] ([N] leads, [X]% of total)

[Confidence note if < 90 days of data]
```

**Execution:**
- Cloudflare Cron Trigger: Monday 6:30 AM EST
- Job queries contact_intelligence, contact_events (last 7 days), agent performance, context_notes
- Nat generates the digest using the template + eval gates
- Email sent via Resend to all users with admin role at 7 AM EST
- Digest also saved to a `weekly_digests` table for in-app display

**Schema:**
```sql
CREATE TABLE weekly_digests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start DATE NOT NULL UNIQUE,
  content TEXT NOT NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

**Tests (minimum 10):**
- Digest generated with correct week date
- Hot lead count matches contact_events
- Stale lead count matches contact_intelligence
- Agent performance section references real metrics
- Context notes checked and referenced
- Confidence note present when < 90 days of data
- Email sent to admin users only
- Digest saved to weekly_digests table
- Job idempotency: running twice doesn't send duplicate emails
- Empty week produces sensible "quiet week" message

**Definition of Done:**
- All tests pass
- Trigger digest generation, verify email content is accurate
- Verify in-app digest matches email

---

## Slice 7: Settings UI (Preferences + Config + Cost Dashboard)

**Goal:** Users configure alert preferences, ownership manages staleness thresholds and context notes, AI cost visibility.

**UI Pages:**
- Settings > Alert Preferences: toggle per alert type, channel selection (email/Slack), Slack webhook URL
- Settings > Staleness Thresholds (admin only): edit stale_days and escalation_days per temperature
- Settings > Context Notes (admin only): list, add, edit, deactivate notes for agents and contacts
- Settings > AI Usage (admin only): monthly token usage by feature, cost estimate, spend trend

**API:**
- CRUD for user_alert_preferences (already in Slice 3)
- CRUD for staleness_config (admin only)
- GET /api/ai/usage — returns aggregated token usage by feature and month

**Tests (minimum 10):**
- Alert preferences persist and load correctly
- Slack webhook URL validated (starts with https://hooks.slack.com/)
- Staleness config editable by admin only
- Agent cannot access staleness config
- Context notes list shows active/inactive correctly
- Expired context notes auto-deactivate
- AI usage endpoint returns correct aggregation
- Settings page renders all sections for admin
- Settings page hides admin-only sections for agents
- Changes to staleness config reflected in next intelligence computation

**Definition of Done:**
- All tests pass
- Admin can configure all settings
- Agent sees only their own preferences
- AI usage shows real data from logged requests

---

## Verification Command (.claude/commands/verify-slice.md)

```
# Verify Current Slice
1. npx tsc --noEmit — fix ALL TypeScript errors
2. npm run lint — fix ALL lint errors (or confirm skipped in config)
3. npm run test — ALL tests must pass
4. Check: any TODO/FIXME comments? Resolve them
5. Check: every new table has RLS policies?
6. Check: every API route validates with Zod?
7. Check: any `any` types? Replace with proper types
8. Check: all scheduled jobs have idempotency via job_runs?
9. Check: all AI outputs go through eval gates?
10. Report: what passed, what failed, what was fixed
```
