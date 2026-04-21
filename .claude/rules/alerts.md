---
globs: ["src/app/api/jobs/**", "src/app/api/alerts/**", "src/lib/alerts/**"]
---

# Alert System Rules

- Every alert MUST have a dedup_key. The UNIQUE constraint prevents duplicates.
- Staleness thresholds come from staleness_config table, NEVER hardcoded values.
- Alert delivery respects user_alert_preferences. Check email_enabled and slack_enabled before sending.
- Failed deliveries stay in 'pending' or 'failed' status for retry. Never delete failed alerts.
- Every scheduled job MUST check job_runs before executing. If already completed for today, return early.
- Job endpoints MUST write to job_runs on start and update on completion.
