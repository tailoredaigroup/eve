---
globs: ["supabase/migrations/**", "src/app/api/**", "src/lib/**"]
---

# Event System Rules

- NEVER write to contact_events from application code. PostgreSQL triggers handle all event creation.
- When mutating contacts, set current_setting('app.current_user_id') before the transaction so triggers can capture the actor.
- Every new table MUST have RLS policies. Admin sees all. Agents see only their assigned contacts' data.
- Use TIMESTAMPTZ not TIMESTAMP for all date columns.
- Use JSONB for flexible metadata fields.
- All migrations MUST include RLS policies inline.
- Use ON CONFLICT for upserts. Never INSERT without deduplication strategy.
