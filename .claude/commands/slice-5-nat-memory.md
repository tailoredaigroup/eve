# Slice 5: Nat Memory (Two-Layer Retrieval + Eval Gates)

Read docs/intelligence-build-plan.md section "Slice 5" and execute it.

## Steps:
1. Update Nat's system prompt with intelligence-aware instructions
2. Implement Nat tool functions: get_contact_intelligence, get_contact_events, get_stale_contacts, get_heating_contacts, get_agent_performance, get_context_notes
3. Implement eval gate pipeline (numerical verification, confidence calibration, context note check)
4. Wire eval gates to run on every Nat response before display
5. Update the Ask Nat page to handle eval gate failures gracefully
6. Write all specified tests (minimum 15)
7. Run verify-slice.md when done

## Critical Rules:
- Nat reads contact_intelligence FIRST (pre-computed, small). Only queries raw events for specific contact detail.
- NEVER load full event history for all contacts.
- Every number Nat states must trace to a query result. Eval gate blocks unverified numbers.
- Check context_notes before any recommendation about agents or contacts.
- No markdown. No em dashes. No asterisks. Plain text only.
- Log token usage for every AI call.
