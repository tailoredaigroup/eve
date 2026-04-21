# Slice 4: Agent Performance Scorecard

Read docs/intelligence-build-plan.md section "Slice 4" and execute it.

## Steps:
1. Implement performance computation logic (no new tables, computed from events + contacts)
2. Create GET /api/performance endpoint (all agents for admin, own for agent)
3. Create GET /api/performance/[agentId] drill-down (admin only)
4. Build /dashboard/performance page with agent view and ownership view
5. Implement color-coded metrics (Green/Yellow/Red)
6. Implement ownership drill-down with contact list, last touch, last note
7. Add "Performance" to sidebar navigation
8. Write all specified tests (minimum 15)
9. Run verify-slice.md when done

## Critical Rules:
- Response time ONLY counts contacts WITH notes. Timestamp-only = "check-in" (separate metric).
- Agents see own scorecard ONLY. Cannot access other agents.
- Ownership sees all agents with comparison and drill-down.
- No peer-to-peer visibility.
- Handle agents with no contacts or no history gracefully (zero/N/A, not error).
