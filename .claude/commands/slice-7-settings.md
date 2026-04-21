# Slice 7: Settings UI (Preferences + Config + Cost Dashboard)

Read docs/intelligence-build-plan.md section "Slice 7" and execute it.

## Steps:
1. Add Alert Preferences section to Settings page
2. Add Staleness Thresholds section (admin only)
3. Add Context Notes management section (admin only)
4. Add AI Usage dashboard section (admin only)
5. Create GET /api/ai/usage endpoint for aggregated token stats
6. Write all specified tests (minimum 10)
7. Run verify-slice.md when done

## Critical Rules:
- Admin-only sections hidden for non-admin users.
- Slack webhook URL validated (must start with https://hooks.slack.com/).
- Changes to staleness config take effect on next nightly job run.
- AI usage shows real data from logged requests, not estimates.
