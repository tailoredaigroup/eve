# Slice 0: Event System Foundation

Read docs/intelligence-build-plan.md section "Slice 0: Event System Foundation" and execute it.

## Steps:
1. Create a Supabase migration for the contact_events table with all indexes and RLS policies
2. Create the PostgreSQL trigger function fn_capture_contact_changes()
3. Create the trigger trg_contact_changes on the contacts table
4. Update the API layer to set current_setting('app.current_user_id') before contact mutations
5. Write all specified tests (minimum 15)
6. Run verify-slice.md when done

## Critical Rules:
- Application code NEVER writes to contact_events directly
- The trigger handles ALL event creation
- RLS: admin sees all, agent sees own contacts only
- One event per changed field, not one event per PATCH
