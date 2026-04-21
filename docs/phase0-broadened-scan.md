# EVE Phase 0 — Broadened Leak Scan

**Generated:** 2026-04-21
**Scope:** HEAD at `977ace1` (main, post-first-rewrite)
**Patterns scanned:** 6 (per Tony's v2 directive)
**Verdict:** SCOPE EXPANDED — STOP BEFORE EDITING

Per Tony's hard constraint: "If the scan surfaces MORE than the already-known 7 files, STOP and report before proceeding."

**It did.** Scope has expanded from 7 files to roughly 24 distinct files touching NCC-specific data. This doc categorizes everything by severity so you can decide what to strip now vs. defer to Phase 1 vocab swap.

---

## Scan results by pattern

### Pattern 1 — Emails ending in `@northerncrossgroup.com`

| File | Lines | Severity |
|---|---|---|
| `supabase/migrations/016_backfill_agents_and_profiles.sql` | 15, 16 | HIGH |

Already known. NCC corporate domain.

### Pattern 2 — "northern cross" / "clearinghouse" brand references

| File | Hits | Class |
|---|---|---|
| `CLAUDE.md` | 1 | NCC product doc (Phase 1 rewrite target) |
| `NCC_EVAL_PLAN.md` | 3 | entire file is NCC-specific |
| `docs/intelligence-build-plan.md` | 3 | NCC-specific build plan |
| `eval-report.json` | 2 | NCC eval output |
| `package-lock.json` | 2 | package name (already updated in package.json, lock file rebuilds) |
| `public/manifest.json` | 1 | PWA brand name — visible to users |
| `scripts/eval-ai.ts` | 2 | references NCC CRM |
| `scripts/eval-email-only.ts` | 1 | references NCC app URL |
| `scripts/reset-schema.sql` | 1 | NCC schema reset |
| `src/__tests__/api/health.test.ts` | 1 | asserts service name |
| `src/__tests__/ui/mobile.test.ts` | 1 | asserts manifest name |
| `src/app/api/health/route.ts` | 1 | returns service name |
| `README.md`, `docs/journal.md`, `docs/phase0-blockers.md`, `docs/phase0-vocabulary-inventory.md` | several | **INTENTIONAL attribution — my Phase 0 docs reference NCC by design** |

### Pattern 3 — Real phone numbers (excluding `555-xxxx` fakes)

All inside `supabase/migrations/016_backfill_agents_and_profiles.sql`:
- 843-473-5225 (Greg Davis)
- 276-451-0015 (Gary Hughes)
- 843-986-7343, 843-247-3502, 858-354-4420, 912-667-2477, 843-473-5225, 276-451-0015 (more contacts being backfilled)

All on migration 016 (already known). Several are NCC customer phone numbers, not just staff.

### Pattern 4 — Supabase URLs

| URL | Where | Severity |
|---|---|---|
| `https://auzenvrewgomyzpdfink.supabase.co` | 3 backfill scripts | HIGH (known) |
| `https://your-project.supabase.co` | `.env.example` | none (placeholder) |
| `https://test.supabase.co` | `src/__tests__/api/health.test.ts` | none (test) |

### Pattern 5 — Hardcoded UUIDs in src/scripts/supabase

| File | Count | Nature |
|---|---|---|
| 3 backfill scripts | 5-7 each | REAL production UUIDs (known) |
| `src/__tests__/*/` various | many | **PATTERN UUIDs** (`a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d`, `550e8400-e29b-41d4-a716-446655440000`) — obviously synthetic test fixtures. LOW severity, probably fine to leave. |

### Pattern 6 — NCC staff name references (case-insensitive match on last names)

**HIGH severity (real names + real emails or UUIDs or phone numbers):**

| File | Hits |
|---|---|
| `scripts/backfill-agent-assignments.mts` | 7 AGENT_MAP entries (known) |
| `scripts/backfill-agent-phone-name.mts` | 7 AGENT_MAP entries (known) |
| `scripts/backfill-csv-email.mts` | 5 AGENT_MAP entries + SKIP_NAMES (known) |
| `scripts/reset-schema.sql` | 4 INSERT agents with `@newcoastcollective.com` emails: Maria Galente, Annette Belcher, Denise Keating, Lea Smith |
| `supabase/migrations/016` | multiple INSERT/UPDATE on real names (known, expanded scope) |

**MEDIUM severity (real last-name Galente in test fixtures, fake emails):**

| File | Hits |
|---|---|
| `src/__tests__/importers/dedup-engine.test.ts` | 12x `last_name: 'Galente'` |
| `src/__tests__/importers/fello-parser.test.ts` | 1x `Maria,Galente,maria@example.com` |
| `src/__tests__/importers/open-house-parser.test.ts` | 1x `Maria Galente,maria@example.com` (known) |
| `src/__tests__/api/me.test.ts` | 1x `last_name: 'Galente'` |
| `src/__tests__/auth/signup.test.ts` | 3x `lastName: 'Galente'` |
| `src/__tests__/ai/call-script.test.ts` | 1x `"Hi Maria, this is Annette from New Coast Collective..."` test string |

**LOW severity (NCC-related content in eval/spec docs and scripts):**

| File | Nature |
|---|---|
| `eval-report.json` | contains real agent names + real property addresses (Long Cove, Spanish Wells, Wexford Dr) + real city (Hilton Head SC) in call script outputs |
| `NCC_EVAL_PLAN.md` | NCC-specific eval plan; multiple real agent references |
| `scripts/eval-ai.ts` | `agents = ['Maria', 'Annette', 'Denise', 'Lea']` in eval test cases, call script scenarios |
| `.env.example` | comment: `# Maria (admin), Annette (agent), Denise (agent), Lea (agent)` |

**IGNORE (false positives or ambiguous):**

- `Emily,Davis,emily.d@example.com,8431234571,654 Marsh Hawk Dr,...` in `layer1-e2e.test.ts` — "Emily Davis" is generic, email is example.com. Looks like a fabricated test fixture. But `8431234571` is a real-format phone with NCC's area code (843). Borderline.
- "Davis" and "Hughes" as surnames appear in generic code contexts (e.g., typescript type definitions). Filter noise, not real leaks.

---

## Consolidated file list

### Already known from v2 (7 files)

1. `scripts/backfill-agent-assignments.mts` — DELETE
2. `scripts/backfill-agent-phone-name.mts` — DELETE
3. `scripts/backfill-csv-email.mts` — DELETE
4. `supabase/migrations/016_backfill_agents_and_profiles.sql` — strip data ops
5. `supabase/migrations/017_coordinator_role.sql` — strip data ops
6. `supabase/migrations/018_is_realtor_flag.sql` — strip data ops
7. `src/__tests__/importers/open-house-parser.test.ts` — rename Maria Galente

### NEW findings (additional 17 files)

**Category I: Real contact info in seed/fixture files (HIGH)**

8. `scripts/reset-schema.sql` — lines 358-361 INSERT real NCC agents with real emails. Similar pattern to migration 016.

**Category II: Real name in test fixtures (MEDIUM)**

9. `src/__tests__/importers/dedup-engine.test.ts` — 12 `last_name: 'Galente'` occurrences
10. `src/__tests__/importers/fello-parser.test.ts` — `Maria,Galente,maria@example.com` CSV test row
11. `src/__tests__/api/me.test.ts` — `last_name: 'Galente'` fixture
12. `src/__tests__/auth/signup.test.ts` — 3x `lastName: 'Galente'` fixture
13. `src/__tests__/ai/call-script.test.ts` — test script uses "Maria", "Annette", "New Coast Collective" in a string literal

**Category III: NCC-specific content files (LOW — probably delete or defer to Phase 1)**

14. `eval-report.json` — entire file is NCC eval output with real call scripts mentioning real communities and real agents. Recommend DELETE (has no ongoing value in EVE).
15. `NCC_EVAL_PLAN.md` — entire file is NCC-specific. Recommend DELETE.
16. `scripts/eval-ai.ts` — NCC-specific eval harness with hard-coded agent names. Recommend DELETE or heavy rewrite in Phase 1.
17. `scripts/eval-email-only.ts` — NCC-specific. Same treatment.
18. `scripts/reset-schema.sql` — NCC schema reset with seed data. DELETE or strip.

**Category IV: Brand/naming refs (Phase 1 vocab swap territory)**

19. `public/manifest.json` — app name "NCC Clearinghouse" (visible to users in PWA install)
20. `src/app/api/health/route.ts` — `service: 'ncc-clearinghouse'` (internal, but publicly exposed at `/api/health`)
21. `src/__tests__/api/health.test.ts` — asserts service name
22. `src/__tests__/ui/mobile.test.ts` — asserts manifest name
23. `CLAUDE.md` — references NCC Clearinghouse in intelligence architecture docs
24. `docs/intelligence-build-plan.md` — NCC-specific build plan

**Category V: Comments/doc strings in .env.example (LOW)**

25. `.env.example:20` — comment listing NCC agent first names as examples

### INTENTIONAL (keep — these are my own Phase 0 docs)

- `README.md` — "Built from NCC Clearinghouse" (explicit attribution)
- `docs/journal.md` — my session log (documentation)
- `docs/phase0-blockers.md` — discusses NCC references (documentation)
- `docs/phase0-vocabulary-inventory.md` — the WHOLE POINT is to list NCC terms
- `docs/phase0-pre-push-check.md` / `docs/phase0-pre-push-check-v2.md` — this series

---

## What changed vs. your plan's assumption

Your second-round remediation plan assumed ~7 files. Actual scope is 18 new files (25 total, minus the 7 intentional ones = 18 actionable).

The bulk of the new findings fall into two buckets:

1. **More real contact info** in migration-adjacent files (reset-schema.sql, and subtle backfills I missed). Same class of leak as #1 — needs scrub.

2. **Name-only test fixtures** — twelve instances of `last_name: 'Galente'` in dedup-engine.test.ts alone. These are test data. The email is always `@example.com`, but seeing your family name twelve times in test fixtures is a moderate PII signal if the repo leaks.

3. **Whole files that are NCC-only** — `eval-report.json`, `NCC_EVAL_PLAN.md`, `scripts/eval-ai.ts`, `scripts/eval-email-only.ts`, `scripts/reset-schema.sql`. These are artifacts of NCC's eval and reset operations. Delete candidates.

4. **Brand/naming leaks** — `public/manifest.json`, `src/app/api/health/route.ts`, `CLAUDE.md`, `docs/intelligence-build-plan.md`. These are Phase 1 vocab-swap territory. Acceptable to leave IF Phase 1 happens before any customer-facing demo.

---

## Updated decisions I need from you

Your original decisions stand (A = delete scripts, B = strip migrations, C = rename fixtures, D = amend in history). But the scope is larger. New decisions:

**E. `scripts/reset-schema.sql`: strip (keep schema, delete INSERT rows) OR delete entire file?**
Recommend: delete. This is a "reset to NCC's known state" utility. EVE will have its own seed pattern.

**F. NCC-only docs (`NCC_EVAL_PLAN.md`, `eval-report.json`, `docs/intelligence-build-plan.md`): delete or keep?**
Recommend: delete `NCC_EVAL_PLAN.md` and `eval-report.json` (they document NCC's specific eval history). `docs/intelligence-build-plan.md` is a generic-ish architecture doc with NCC-specific examples — could strip or keep; your call.

**G. NCC-only scripts (`scripts/eval-ai.ts`, `scripts/eval-email-only.ts`): delete or strip?**
Recommend: delete. These are eval harnesses with NCC fixtures baked in. EVE will need its own eval strategy.

**H. Brand/naming (manifest, health route, CLAUDE.md refs): touch now or defer to Phase 1 vocab swap?**
Recommend: defer to Phase 1. These are exactly what the vocab swap is for. Touching them in this push means a third re-amend; deferring means those brand refs briefly appear in the first EVE commit on GitHub. For a private repo with trusted viewers this is acceptable.

**I. Test fixtures using `last_name: 'Galente'`: rename all 17+ instances or accept as low-risk?**
Recommend: rename. Bulk find-and-replace across test files: `last_name: 'Galente'` → `last_name: 'Smith'`, and handle the CSV rows similarly. ~15 minutes.

**J. Call-script test with "Hi Maria, this is Annette from New Coast Collective": rename?**
Recommend: rename. Simple string swap.

---

## What the CLI did NOT do

- No deletion of any file
- No edits to any file
- No second history rewrite
- No rename of test fixtures
- Repo still at `977ace1` with backup tag `pre-rewrite-backup → e2e62c3`

---

## Cost

This round: ~$0.60 for the expanded scan + doc write. Total session spend: ~$2.40. Well under ceiling.

Waiting on your decisions E-J before touching anything.
