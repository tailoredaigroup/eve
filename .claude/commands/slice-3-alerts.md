# Slice 3: Alert System

Read docs/intelligence-build-plan.md section "Slice 3" and execute it.

## Steps:
1. Create migration for alert_events and user_alert_preferences tables
2. Implement alert detection logic as POST /api/jobs/check-alerts endpoint
3. Implement email delivery via Resend
4. Implement Slack delivery via incoming webhook
5. Implement dedup_key logic preventing duplicate alerts
6. Implement escalation logic (alert to agent -> escalate to ownership after N days)
7. Create alert list and dismiss endpoints
8. Create CRUD for user_alert_preferences
9. Write all specified tests (minimum 20)
10. Run verify-slice.md when done

## Critical Rules:
- dedup_key = {contact_id}:{alert_type}:{date_window}. UNIQUE constraint. No duplicates.
- Stale lead dedup uses weekly window. Hot lead uses daily window.
- Failed deliveries stay 'pending' or 'failed' for retry on next run.
- Read alert channel from user_alert_preferences. Respect email/slack toggles.
- Job idempotency via job_runs.
