## Deploy Protocol

- Deploy via `git push` to main. Cloudflare builds automatically on Linux.
- Do NOT deploy from Windows locally. Next.js + styled-jsx has a readlink bug on Windows that blocks builds regardless of Node version.
- Node 22 LTS required for local dev. Use `fnm use 22` before running dev server or tests.
- Pin Node version: `.nvmrc` should contain `22` at repo root.

## Secret Management

- **NEVER commit secrets or environment values to the repo.** Not `wrangler.toml`, not `.env`, not anywhere. EVE is treated as a public-repo pattern even when the repo is private. Assume anything in git is readable by anyone who ever has or will have repo access.
- Cloudflare Workers variables are injected at deploy time via `wrangler secret put <NAME>` or the Cloudflare dashboard. The `wrangler.toml` intentionally contains no `[vars]` block.
- Local dev: set values in `.env.local` only. `.env.local` is in `.gitignore` via the `.env.*` wildcard. Never copy `.env.local` into chat or docs.
- If you see a secret in source code, a commit, or chat history: STOP, flag it, and rotate the credential. A secret that touched a commit is burned even after removal.
- Pre-push secret scan is mandatory before first push to any new remote. See `docs/phase0-pre-push-check.md` for the 16-point verification pattern.

## Known Phase 1 brand-swap TODOs

These NCC brand references were deferred from the Phase 0 scrub (rounds 1 through 4) and MUST be addressed during the Phase 1 vocab swap. The most critical items have `MUST SWAP BEFORE FIRST PRODUCTION DEPLOY` noted.

### Visible to external callers (MUST SWAP BEFORE FIRST PRODUCTION DEPLOY)

- `public/manifest.json` — PWA app name is still "NCC Clearinghouse" (visible in install prompts)
- `src/app/api/health/route.ts` — returns `service: 'ncc-clearinghouse'` to public callers at `/api/health`
- `src/app/layout.tsx` — meta description says "New Coast Collective Data Clearinghouse — AI-First Real Estate Operations"
- `src/app/login/page.tsx` — email input placeholder `"agent@newcoastcollective.com"`
- `src/app/reset-password/page.tsx` — email input placeholder `"maria@newcoastcollective.com"`
- `src/app/api/queue/[id]/send/route.ts` — default message subject `"A message from New Coast Collective"`
- `src/lib/services/email-sender.ts` — default From address `"NCC Clearinghouse <noreply@newcoastcollective.com>"`

### AI system prompts (brand-baked into LLM calls)

- `src/lib/ai/call-script.ts` — SYSTEM prompt tells the model it writes for New Coast Collective, with specific SC Lowcountry geography
- `src/lib/ai/email-copy.ts` — SYSTEM prompt + hardcoded email footer with real NCC address "4 Clarks Summit Dr, Bluffton, SC 29910"
- `src/lib/ai/smart-routing.ts` — SYSTEM prompt references New Coast Collective and SC Lowcountry
- `src/lib/ai/ask-ncc.ts` — file name AND contents reference "NCC Clearinghouse"
- `src/lib/batch/generators.ts` — email system prompt + footer with NCC address

### Test assertions pinning the above

- `src/__tests__/api/health.test.ts` — asserts `service: 'ncc-clearinghouse'`; must update in parallel with health route
- `src/__tests__/ui/mobile.test.ts` — asserts manifest.json name
- `src/__tests__/batch/queue-api.test.ts` — test message uses "Maria" as signature and references "Sea Pines" (NCC community)

### Geography refs (real NCC service area — broader brand signal)

Appear in production source and test fixtures: Palmetto Bluff, Hilton Head, Long Cove, Spanish Wells, Wexford, Bluffton, Sea Pines, Sea Islands, Beaufort, "SC Lowcountry". EVE's service area is home services — these community names will need to be swapped for whatever EVE's ICP geography is (or removed if generic).

Known-affected files:
- `src/app/dashboard/contacts/page.tsx`
- `src/lib/ai/email-copy.ts`
- `src/lib/ai/call-script.ts`
- `src/lib/ai/smart-routing.ts`
- `src/lib/batch/generators.ts`
- many test fixtures under `src/__tests__/`

### Internal brand refs (lower priority)

- `CLAUDE.md` — Intelligence Layer Architecture section below references "NCC Clearinghouse" throughout
- `docs/intelligence-build-plan.md` — NCC-specific build plan with original NCC system prompts
- `src/lib/services/agents.ts:20` — comment references "Maria" as an admin realtor example
- `scripts/verify-schema.ts` — stale doc comment references deleted `reset-schema.sql`; also references NCC-specific column names like `ncc_composite_score` and `fub_contact_id`
- Column names: `ncc_composite_score` on contacts table — Phase 1 rename candidate
- Column/table naming: `brokerage_context`, `team_context` tables (per `docs/phase0-vocabulary-inventory.md` recommendations)

### Phase 1 pre-swap protocol

Before executing the vocab swap, read `docs/phase0-vocabulary-inventory.md` for the full ambiguity analysis (especially: `agent` overloads three distinct meanings, do NOT do a blind sed). Use AST-aware refactoring or file-scoped edits, not global find-and-replace.

## QA Protocol

- **Structural QA (Claude Code):** TypeScript compilation, test suite (vitest), HTTP smoke tests against live URL, static code review (auth checks, validation, rate limiting).
- **Browser QA (Claude Chrome Extension):** Login flow, page navigation, form submissions, UI state persistence, visual rendering. Give the extension a numbered checklist and ask for PASS/FAIL on each item.
- Run both agents, cross-reference findings, fix in priority order (security > functional > visual).
- After fixes: commit, push, Cloudflare builds, then re-verify with Chrome extension on production.

## Known Patterns and Gotchas

- **Zod `.default()` + `.partial()` on PATCH endpoints:** Zod defaults fire before partial's optional wrapper. A PATCH sending only `{ lead_stage: "engaged" }` will get `tags: []`, `segments: []`, and all other defaulted fields injected. Fix: intersect Zod output with `Object.keys(rawRequestBody)` so only client-sent fields reach Supabase.
- **Signup is locked to admin-only.** Public `/signup` route shows "Contact your administrator." Do not re-enable open signup without explicit decision.
- **FUB integration:** Not configured. Settings page buttons are disabled with "Configure FUB API key first" message until `FUB_API_KEY` and `FUB_WEBHOOK_SECRET` are set in `.env`.
- **Bulk actions (Stage, Tag, Assign):** Being wired up as part of Fix 3 in the active task below. Export already works.
- **OpenNext/Cloudflare warnings:** OpenNext warns about Windows compatibility on every build. Ignore locally since deploys run on Linux via Cloudflare.

## ACTIVE TASK: Fixes 8-9 (Fixes 1-7 already shipped)

Do NOT touch any logic that already passed QA. Fixes 1-7 already shipped in prior commits.

Work through fixes in order. Run `npx vitest run` after each fix to catch regressions early. Push once at the end when everything passes.

**FIX 8 (Contact detail action buttons):**
Three buttons on the contact detail page do nothing when clicked. Make them functional:

- "Log Agent Contact": On click, record a touch point. PATCH the contact via API to set `last_agent_contact` to the current timestamp in the Engagement section, increment `total_interactions` by 1. Show toast "Contact logged."

- "Export to Email List": On click, export this single contact's name + email as a CSV download (or add to an email export queue). Show toast "Added to email export" or trigger a download. If no email exists on the contact, show toast error "No email address on file."

- "Export to Postcard List": Same pattern but export name + mailing address for postcard. Toast "Added to postcard export" or trigger download. If no address, toast error "No mailing address on file."

All three need real functionality, toast feedback, and graceful handling when data is missing.

**FIX 9 (Clickable contact info):**
On the contact detail page, phone number and email address are plain text. Make them interactive:

- Email: Wrap in `<a href="mailto:{email}">` so clicking opens the user's email client.
- Phone: Wrap in `<a href="tel:{phone}">` so clicking initiates a call.

Both should have hover styling (underline, color change) so they look clickable.

After ALL fixes pass: `git add`, `git commit`, `git push`.

---

## Last QA Run: April 1, 2026

- 10 bugs found and fixed across 3 rounds (code review + 2 browser verification passes)
- 463 tests passing across 29 test files, 2 new tests added (admin auth)
- 15 files changed, security hardened (signup lockdown, API 401s for unauthenticated requests)
- Commit history: `13f63f2` (8 initial fixes) → `a55d06f` (bulk actions + tag fix v1) → `83aac62` (Zod default fix)

---

## Intelligence Layer Architecture

The intelligence layer adds event sourcing, proactive alerts, agent performance tracking, and AI memory to the existing NCC Clearinghouse. All new tables live in the same Supabase database. All new endpoints follow existing patterns.

### Core Principle
Every contact mutation is captured as an event by PostgreSQL triggers. The event stream is the single source of truth for all intelligence features. Application code NEVER writes events directly. Triggers handle it.

### New Tables (in build order)
- `contact_events` — Every change to a contact, captured by DB triggers
- `context_notes` — Ownership flags on agents/contacts that Nat must check
- `staleness_config` — Stage-aware thresholds for stale lead detection
- `contact_intelligence` — Pre-computed summaries, refreshed nightly
- `alert_events` — Alert delivery tracking with dedup keys
- `user_alert_preferences` — Per-user channel + type preferences
- `job_runs` — Idempotency tracking for scheduled jobs

### Critical Rules

#### Event System
- NEVER write to contact_events from application code. PostgreSQL triggers handle all event creation.
- The trigger compares OLD and NEW row values on every contacts UPDATE. One event per changed field.
- Actor information passed via `current_setting('app.current_user_id')` set by the API layer before each transaction.
- RLS on contact_events: agents see events for their assigned contacts only. Ownership sees all.

#### Alert System
- Every alert has a dedup_key (contact_id + alert_type + date_window). UNIQUE constraint prevents duplicates.
- Staleness thresholds come from staleness_config table, NOT hardcoded values.
- Hot leads stale at 3 days. Warm at 7. Cold at 30. Configurable by ownership.
- A lead is only stale if there's no upcoming next step AND no engagement within the threshold.
- Alert delivery supports email (Resend) and Slack (incoming webhook). User chooses in preferences.

#### Nat AI
- Nat reads from contact_intelligence (pre-computed) first. Only queries raw contact_events for specific detail about a single contact.
- NEVER load full event history for all contacts into context.
- Every number Nat outputs must trace to a query result. No fabricated stats.
- Confidence calibrated to data volume: under 30 days = "early signal", 30-90 = "emerging pattern", 90+ = full confidence.
- Check context_notes before making recommendations about any agent or contact.
- No markdown in Nat responses. No em dashes. No asterisks. Plain text only.

#### Scheduled Jobs
- Use Cloudflare Cron Triggers (native to Workers).
- Every job writes to job_runs table before starting. Check for existing completed run for same job_name + run_date before executing.
- Intelligence computation: daily 5 AM EST
- Alert checks: daily 6 AM EST
- Weekly digest: Monday 6:30 AM EST (email sends at 7 AM)

#### Performance Scorecard
- Response time only counts agent contacts WITH notes. Timestamp-only touches are "check-ins" (separate metric).
- Agents see own metrics only. Ownership sees all agents.
- No peer-to-peer visibility in v1.

### Commands
- `npm run test` — vitest, all tests must pass
- `npm run build` — next build --turbopack (local dev only)
- `npx tsc --noEmit` — typecheck
- Deploy via git push to main (Cloudflare builds on Linux)
- Do NOT deploy from Windows locally

### Build Process
We build in vertical slices. See docs/intelligence-build-plan.md for slice-by-slice execution.

---

## Intelligence Upgrades (8 Patterns from EVE-OS) — April 7, 2026

### Feature Flag System
All new patterns controlled via `src/lib/feature-flags.ts`. Flags default enabled. Disable via env: `FEATURE_FLAG_{NAME}=false` (e.g., `FEATURE_FLAG_EVENT_HOOKS=false`).

Available flags: `event_hooks`, `session_search`, `memory_budget`, `silent_suppression`, `boot_automation`, `personality_layer`, `hierarchical_context`, `trajectory_capture`.

### Pattern 1: Event Hooks (src/lib/hooks/)
- `EventEmitter` singleton with register/unregister/emit
- `AuditLogHook` writes to `audit_hooks_log` table
- `WebhookHook` POSTs to external URLs with 5s timeout
- Wired into: Nat conversation (ask route), digest generation, alert compliance detection
- API: `GET /api/audit-log` (admin only, paginated, filterable by event_type)
- Migration: `019_event_hooks.sql`

### Pattern 2: Session Search (src/lib/search/)
- Full-text search on `nat_messages` table using PostgreSQL tsvector + GIN index
- ILIKE fallback when tsvector returns no results
- Recall phrase auto-detection in Nat chat ("did we", "last time", "previously", etc.)
- Detected recalls auto-inject search results into Nat's system prompt
- All Nat conversations saved for future search
- API: `GET /api/search/sessions?q=keyword&agent_id=uuid`
- Migration: `020_session_search.sql`

### Pattern 3: Bounded Memory (src/lib/memory/)
- Hard character budgets: agent 2200, org 2200, total 4400 chars
- Auto-consolidation triggered at 80% capacity using cheapest AI model
- Capacity header injected into Nat system prompt: `MEMORY [67% — 2,948/4,400 chars]`
- Pre-save budget check blocks new entries when over budget
- No migration (application logic on existing context_notes table)

### Pattern 4: Silent Suppression (src/lib/services/suppression.ts)
- Digest relevance check: suppress delivery when all items routine
- Criteria for non-suppression: hot leads, 5+ stale leads, 3+ unacted alerts, coaching needs, uncontacted agents, active context notes
- Suppressed digests saved to DB (audit trail) but not emailed
- API responses include `suppressDelivery` and `suppressionReason`
- Migration: `021_silent_suppression.sql`

### Pattern 5: Boot Automation (src/lib/boot/)
- Per-agent morning startup checklist with 4 default steps
- Steps: health_check (required), overnight_alerts, briefing_generation, memory_status
- Each step runs with timeout isolation (Promise.race). Failed steps don't block others
- Boot results saved to `org_boot_config.last_boot_result`
- API: `GET/PUT /api/boot`, `POST /api/boot/run`, `GET /api/boot/history`
- Migration: `022_boot_automation.sql`

### Pattern 6: Personality Layer (src/lib/personality/)
- Per-agent Nat personality config (voice, style, forbidden/required patterns)
- 60-second in-memory cache to avoid redundant DB reads
- Default personality: experienced realtor, short and direct, no em dashes/asterisks
- Prompt block max 1500 chars, injected before mode-specific instructions
- API: `GET/PUT /api/personality`
- Migration: `023_personality_layer.sql`

### Pattern 7: Hierarchical Context (src/lib/context/)
- Three context layers: brokerage (1500 chars), team (1000 chars), agent (500 chars)
- Total budget: 3000 chars. Over-budget layers auto-truncated with note
- Brokerage context seeded with NCC defaults in migration
- API: `GET/PUT /api/context/brokerage` (admin), `GET/POST /api/context/teams`, `PUT /api/context/teams/:id`
- Migration: `024_hierarchical_context.sql`

### Pattern 8: Trajectory Capture (src/lib/trajectory/)
- Records every step of Nat multi-step workflows
- Workflows with 5+ steps auto-flagged as skill candidates
- TrajectoryRecorder class: startRecording, recordStep, finishRecording
- AI-powered pattern analysis for skill candidates
- API: `GET /api/trajectories`, `GET /api/trajectories/:id`, `POST /api/trajectories/analyze` (admin)
- Migration: `025_trajectory_capture.sql`

### Migration Application Order (Supabase SQL Editor)
1. `019_event_hooks.sql` — audit_hooks_log table
2. `020_session_search.sql` — nat_messages + tsvector + search function
3. `021_silent_suppression.sql` — suppress_delivery column on weekly_digests
4. `022_boot_automation.sql` — org_boot_config table
5. `023_personality_layer.sql` — agent_personality table
6. `024_hierarchical_context.sql` — brokerage_context + team_context tables
7. `025_trajectory_capture.sql` — trajectories table

### Test Coverage
120 new tests across 8 test files (all passing):
- `src/__tests__/hooks/event-hooks.test.ts` (19 tests)
- `src/__tests__/search/session-search.test.ts` (20 tests)
- `src/__tests__/memory/budget.test.ts` (11 tests)
- `src/__tests__/services/suppression.test.ts` (11 tests)
- `src/__tests__/boot/boot-automation.test.ts` (20 tests)
- `src/__tests__/personality/personality.test.ts` (13 tests)
- `src/__tests__/context/hierarchical-context.test.ts` (12 tests)
- `src/__tests__/trajectory/trajectory-capture.test.ts` (14 tests)
