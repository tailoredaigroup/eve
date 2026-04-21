# Slice 1: Agent Interaction Notes + Context Notes

Read docs/intelligence-build-plan.md section "Slice 1" and execute it.

## Steps:
1. Create migration for context_notes table with RLS
2. Update Log Agent Contact endpoint to accept optional note field
3. Store note in contact_events metadata
4. Create CRUD endpoints for context_notes (admin only)
5. Update contact detail UI: Log Agent Contact opens modal with note textarea
6. Add Activity Timeline section to contact detail showing events with notes
7. Add Context Notes section (admin only) to contact detail
8. Write all specified tests (minimum 12)
9. Run verify-slice.md when done

## Critical Rules:
- Note is optional on Log Agent Contact. Must still work without note.
- Context notes are admin-only. RLS enforced.
- Activity timeline shows events in reverse chronological order
