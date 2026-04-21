# Slice 2: Contact Intelligence + Staleness Config

Read docs/intelligence-build-plan.md section "Slice 2" and execute it.

## Steps:
1. Create migration for staleness_config, contact_intelligence, and job_runs tables
2. Seed staleness_config with defaults (hot:3, warm:7, cool:14, cold:30, dead:90)
3. Implement the nightly computation job as a POST /api/jobs/compute-intelligence endpoint
4. Implement computation logic: score trajectory, staleness, relationship health, key events
5. Implement job idempotency via job_runs table
6. Create GET /api/contacts/[id]/intelligence endpoint
7. Write all specified tests (minimum 18)
8. Run verify-slice.md when done

## Critical Rules:
- Staleness is stage-aware. Thresholds come from staleness_config, NEVER hardcoded.
- "Meaningful contact" = agent contact WITH a note. Timestamp-only does not count.
- Job must be idempotent: running twice on same date = same results, no errors.
- A lead is only stale if there's no upcoming next step AND no engagement within threshold.
