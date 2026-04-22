# EVE Phase 1 — Kickoff Anchor

**Status:** Not started. Blocked on Tony's midday decisions.
**Created:** 2026-04-21 by launchpad-prep CLI session.
**Read this before starting Phase 1.** This is the entry point for the next CLI session.

---

## Context

EVE is a clean clone of NCC Clearinghouse with NCC-specific data, credentials, and identity scrubbed from history. Phase 0 (the demolition phase) is complete and pushed to `github.com/TAILOREDAIGROUP/eve` on `main`. The codebase still speaks real-estate vocabulary (agent, realtor, property_value, NCC system prompts, SC Lowcountry geography) because vocabulary swaps were deferred to Phase 1 by design.

Phase 1 (the construction phase) makes the EVE clone speak home services. It is NOT a "build new features" phase. It is a "rewrite what's already here so it makes sense for the new ICP" phase.

Phase 0 audit trail lives in:
- `docs/journal.md` — full session log
- `docs/phase0-blockers.md` — the 3 decisions Tony must make before Phase 1
- `docs/phase0-vocabulary-inventory.md` — full ambiguity analysis (read before any swap)
- `docs/phase0-pre-push-check-v3.md` — final pre-push verification record
- `CLAUDE.md` "Known Phase 1 brand-swap TODOs" section — the canonical list of what needs swapping

---

## Pre-flight checklist (Tony's work, must be done before Phase 1 session starts)

The CLI cannot start Phase 1 until ALL of these are true. If any are missing, stop and ask.

- [ ] **Vocab decisions recorded.** All 7 picks in `docs/phase0-blockers.md` filled in (agent→?, team→?, property_value→?, realtor→?, Fello/FUB keep-or-rip, MLS removal, lifecycle terms hold). Recommendations exist in the doc — Tony confirms or overrides each one.
- [ ] **Supabase project created.** New EVE-only project provisioned (NOT shared with NCC). Project URL, anon key, and service_role key populated in `E:/eve/.env.local` (which is gitignored). Never paste keys in chat.
- [ ] **Cloudflare target confirmed.** Worker name decided (recommendation: `eve-app`), subdomain decided (recommendation: `app.teameve.com`), DNS pointed at Cloudflare, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in `.env.local`.
- [ ] **This document reviewed.** Tony has read this file, agrees with the work order below, and approves the plan.

If any item above is unchecked, the CLI must stop and ask Tony to complete it before proceeding.

---

## Phase 1 work order (execute in sequence)

### Step 1 — Apply vocabulary decisions

Read the picks from `docs/phase0-blockers.md`. For each pick, do a scoped, file-by-file rewrite. Per `docs/phase0-vocabulary-inventory.md`: do NOT do a blind sed. The word `agent` has three distinct meanings (user role, AI agent, actor type). Use AST-aware refactoring or per-file edits.

Run `npx tsc --noEmit` after each scoped replacement to catch breakage early. Commit per vocabulary decision (one commit per term), not all at once.

### Step 2 — Rewrite AI system prompts for home services ICP

Files with NCC brand or real-estate assumptions baked into LLM calls (per CLAUDE.md "AI system prompts" section):

- `src/lib/ai/call-script.ts` — SYSTEM prompt with NCC + SC Lowcountry geography
- `src/lib/ai/email-copy.ts` — SYSTEM prompt + hardcoded NCC address footer
- `src/lib/ai/smart-routing.ts` — SYSTEM prompt with NCC + SC Lowcountry
- `src/lib/ai/ask-ncc.ts` — file name AND contents reference NCC Clearinghouse
- `src/lib/batch/generators.ts` — email system prompt + footer with NCC address

Each file gets a scoped rewrite that swaps:
- Brand identity (NCC → EVE's home-services identity per Tony's vocab picks)
- Geography (SC Lowcountry communities → EVE's ICP geography, or genericize)
- Domain framing (real estate listings/buyers/sellers → home services jobs/quotes/customers)
- Footer address (real NCC address → EVE's address per Tony, or remove if none yet)

`src/lib/ai/ask-ncc.ts` also needs to be renamed (to whatever Tony's vocab picks suggest, e.g., `ask-eve.ts`). Update all imports.

### Step 3 — Swap remaining brand and naming

Per CLAUDE.md "Visible to external callers" section. These are all user-visible and MUST be swapped before any production deploy:

- `public/manifest.json` — PWA app name (currently "NCC Clearinghouse")
- `src/app/layout.tsx` — meta description (currently NCC + real estate)
- `src/app/login/page.tsx` — email placeholder (currently `agent@newcoastcollective.com`)
- `src/app/reset-password/page.tsx` — email placeholder (currently `maria@newcoastcollective.com`)
- `src/app/api/queue/[id]/send/route.ts` — default message subject (currently "A message from New Coast Collective")
- `src/lib/services/email-sender.ts` — default From address (currently NCC noreply)

Test assertions pinning the above must update in parallel:
- `src/__tests__/ui/mobile.test.ts` — manifest.json name assertion
- `src/__tests__/batch/queue-api.test.ts` — test message uses "Maria" + "Sea Pines"

Also update internal brand refs (lower priority but tracked):
- `src/lib/services/agents.ts:20` — comment references "Maria" as admin realtor example
- `CLAUDE.md` Intelligence Layer Architecture section (still says "NCC Clearinghouse" throughout)
- `docs/intelligence-build-plan.md` — NCC-specific build plan

### Step 4 — Apply Supabase migrations to the new EVE database

Per `docs/phase0-blockers.md` Blocker 2, migrations 001 through 025 are inherited from NCC unchanged. They still reference real-estate column names (`ncc_composite_score`, etc.) — that's intentional for Phase 1. Vocab-driven column renames will produce new migrations 026+ AFTER step 1 completes.

Apply order: run each migration via the Supabase SQL Editor, or via `scripts/apply-migrations.ts` if that script exists and `.env.local` is populated. Verify with `scripts/verify-schema.ts`.

### Step 5 — First Cloudflare deploy to confirmed subdomain

Update `wrangler.toml`:
- `name = "ncc-clearinghouse"` → `name = <Tony's chosen Worker name>`
- Routes, if applicable
- `compatibility_date` if Cloudflare suggests bumping

Set Cloudflare Workers secrets via `wrangler secret put`:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- Any Resend, Slack webhook, or AI provider keys per `.env.example`

Push to main. Cloudflare builds on Linux. Per `feedback_no_local_npm_install_eve.md` and `feedback_no_local_vitest.md`, this is the authoritative build/test environment.

### Step 6 — Smoke test

After Cloudflare reports deploy success:

- `curl https://<subdomain>/api/health` — must return `service: "eve"` and `status: "ok"`
- Visit landing page in browser — must render without NCC brand artifacts
- Send a test transactional email — must arrive with EVE From address, not NCC
- Open Nat (or whatever the AI agent is named post-vocab-pick) and ask a question — response must frame in home services context, not real estate

If any smoke test fails, STOP. Do not declare Phase 1 done.

---

## Known open questions for Tony (answer in spec mode, not during execution)

These are product decisions, not implementation details. They block Phase 2 but not Phase 1.

- **What does EVE actually DO on day one?** Walk every inherited NCC feature (contacts, pipelines, alerts, Nat AI, weekly digest, batch generators, performance scorecard, intelligence layer, the 8 EVE-OS patterns). For each, mark KEEP / CUT / REWRITE. Without this, Phase 2 has no scope.
- **Who is EVE's first user?** Roofing? Plumbing? HVAC? Generic home services aggregator? The vocab pick for "agent" and the AI system prompt rewrites depend on this. If the answer is "generic," Phase 1 still proceeds with neutral home-services language.
- **What's the minimum viable happy path for the first customer demo?** From signup to "AI did something useful for me." This shapes which Phase 2 features are P0 vs P1 vs cut.

---

## Out of scope for Phase 1

Anything that requires writing new features. Phase 1 is "make the clone speak home services." Phase 2 is "build what home services needs that real estate didn't."

Specifically out of scope:
- Designing home-services lifecycle stages (prospect → quoted → scheduled → completed → invoiced → reviewed). That's a Phase 2 product decision and needs real customer conversations.
- Integrating home-services lead sources (Yelp, Google LSA, Angi, etc.). Phase 2.
- Pricing model, onboarding flow, marketing site. All downstream of Phase 1.
- Cutting NCC features. Phase 1 keeps everything; Phase 2 prunes per Tony's KEEP/CUT/REWRITE pass.

---

## Hard constraints for the Phase 1 CLI session

- Do NOT improvise vocab swaps. Use Tony's recorded decisions only.
- Do NOT do blind find-and-replace. `agent` has 3 meanings; same risk pattern exists for other terms.
- Do NOT deploy until step 5 prerequisites are confirmed (Supabase migrations applied, secrets set, wrangler.toml updated, Tony approved).
- Do NOT skip the smoke test. A green Cloudflare build is not the same as a working app.
- Do NOT touch backup tags `pre-rewrite-backup` or `pre-rewrite-v2-backup`.
- Do NOT run `npm install` or vitest locally. Cloudflare Linux is the authoritative environment per `feedback_no_local_*.md` memory.

Cost ceiling for the Phase 1 session: TBD by Tony at session start. Suggest $5 cap given the file-by-file scope.
