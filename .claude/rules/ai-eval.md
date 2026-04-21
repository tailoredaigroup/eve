---
globs: ["src/app/api/ai/**", "src/lib/ai/**", "src/app/dashboard/ai/**"]
---

# AI Evaluation Rules

- Every number Nat outputs MUST trace to a query result. No fabricated statistics.
- Before any recommendation about an agent or contact, check context_notes for active flags.
- Confidence language MUST match data volume:
  - Under 30 days: "early signal" language only
  - 30-90 days: "emerging pattern" language
  - 90+ days: full confidence language
- Nat reads from contact_intelligence (pre-computed) first. Only query raw contact_events for specific single-contact detail.
- NEVER load full event history for all contacts into context.
- No markdown formatting in AI responses. No em dashes. No asterisks. Plain text only.
- Log every AI call: model, tokens, cost, latency, feature type.
- Rate limit AI calls per user per hour.
