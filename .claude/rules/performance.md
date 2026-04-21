---
globs: ["src/app/api/performance/**", "src/app/dashboard/performance/**"]
---

# Performance Scorecard Rules

- Response time ONLY counts agent contacts WITH notes. Timestamp-only contacts are "check-ins" (separate metric).
- Agents see only their own metrics. RLS enforced.
- Ownership (admin) sees all agents with comparison views.
- No peer-to-peer agent visibility in v1.
- Handle agents with zero contacts or zero history gracefully. Show N/A, not errors.
- Color coding (Green/Yellow/Red) is relative to team performance, not absolute thresholds.
