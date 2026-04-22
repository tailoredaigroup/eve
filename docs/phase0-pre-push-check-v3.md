# EVE Phase 0 — Pre-Push Verification v3 (round 4 remediation complete)

**Generated:** 2026-04-21
**Target remote:** `https://github.com/TAILOREDAIGROUP/eve.git`
**Local HEAD:** `f65b3f1` on `main` (3 commits, second rewrite complete)
**Backup tags preserved:**
- `pre-rewrite-backup` → `e2e62c3` (original pre-remediation HEAD)
- `pre-rewrite-v2-backup` → `977ace1` (pre-round-4 HEAD)

## VERDICT: PASS — safe to push

All HIGH and MEDIUM severity leaks scrubbed. Remaining brand references in production source are explicitly deferred to Phase 1 per Tony's decision H and fully documented in `CLAUDE.md` under "Known Phase 1 brand-swap TODOs".

---

## What round 4 did

### Deletions (8 files)

Per decisions A, E, F, G:
- `scripts/backfill-agent-assignments.mts` (NCC staff UUIDs + URL)
- `scripts/backfill-agent-phone-name.mts` (same)
- `scripts/backfill-csv-email.mts` (same)
- `scripts/reset-schema.sql` (NCC staff INSERTs)
- `scripts/eval-ai.ts` (NCC-specific eval harness)
- `scripts/eval-email-only.ts` (NCC-specific)
- `eval-report.json` (NCC eval output with real call scripts + addresses)
- `NCC_EVAL_PLAN.md` (NCC-specific planning doc)

### Migration strips (3 files, decision B)

- `supabase/migrations/016_backfill_agents_and_profiles.sql` — reduced to no-op placeholder (entire file was data ops, no schema changes)
- `supabase/migrations/017_coordinator_role.sql` — kept `ALTER TABLE agents DROP/ADD CONSTRAINT`; removed 4 UPDATE data ops
- `supabase/migrations/018_is_realtor_flag.sql` — kept `ALTER TABLE agents ADD COLUMN is_realtor`; removed 2 UPDATE data ops

Each stripped file has a header comment explaining the removal and pointing future devs to `supabase/seed.sql` for EVE's own seed data.

### Seed strip (1 file, gate catch)

**Step 6 gate caught this one — it was NOT in Tony's v2 remediation list.** `supabase/seed.sql` had 4 INSERTs of real NCC staff (same class as deleted `reset-schema.sql`). Fixed inline per "fix and re-scan" directive:
- Removed 4 staff INSERTs at top of file
- Kept 7 routing rules (lead-temperature-based campaigns) — these are NCC-ICP config but not PII; Phase 1 will rewrite for EVE's home-services ICP

### Test fixture renames (17 files, decisions C, I, J)

- `Galente` → `Testman` (bulk replace_all across 13 test files)
- `Maria` → `Sample` (in files where Maria paired with Testman/NCC data: types/database.test.ts, auth/signup.test.ts)
- `maria@newcoastcollective.com` → `sample@example.com`
- `maria@example.com` → `sample@example.com` (including `maria.old@example.com` → `sample.old@example.com` and `maria.new@example.com` → `sample.new@example.com` in layer1-e2e.test.ts)
- `Annette` → `Alex` (call-script.test.ts only)
- `New Coast Collective` → `Sample Realty` (call-script.test.ts only)
- `assign this to Denise` → `assign this to Dakota` (session-search.test.ts natural-language test input)

### .env.example

Removed inline comment listing NCC agent first names. Replaced with neutral "EVE will define its own seed users" guidance.

### CLAUDE.md expanded Phase 1 TODO (decision H)

Added full section "Known Phase 1 brand-swap TODOs" documenting every deferred NCC brand reference. Includes:
- 7 files flagged `MUST SWAP BEFORE FIRST PRODUCTION DEPLOY` (user-visible or public-API-facing brand refs)
- 5 files with AI system prompts baking in NCC brand + SC Lowcountry geography
- 3 test files pinning the above via assertions
- Geography refs (Palmetto Bluff, Hilton Head, Long Cove, etc.)
- Internal brand refs (column names like `ncc_composite_score`)
- Phase 1 pre-swap protocol warning about `agent` triple-overload

### History rewrite (decision D, second one)

Same stash-and-amend pattern as round 2:
1. Staged all 32 changes (20 modifications + 8 deletions + 3 new docs + 1 re-stripped seed)
2. Saved commits 2+3 as format-patch
3. Reset --hard HEAD~2 (to old commit 1 = `4e38f53`)
4. Popped stash to restore changes on top
5. Staged + `commit --amend --no-edit`
6. `git am` to reapply commits 2+3

**New SHAs after round 4 rewrite:**
- Commit 1: `647f601` (was `4e38f53` → `452294f` originally)
- Commit 2: `df880ef` (was `230d27e` → `1ec5124` originally)
- Commit 3: `f65b3f1` (was `977ace1` → `e2e62c3` originally)

---

## Verification results

### Structural

| # | Check | Result |
|---|---|---|
| 1 | `pwd` = `/e/eve` | PASS |
| 2 | git dir = `.git` | PASS |
| 3 | branch = `main` | PASS |
| 4 | commit count = 3 | PASS |
| 5 | HEAD = `f65b3f1` | PASS |
| 6 | clean working tree | PASS |
| 7 | no remote | PASS |

### Secret / credential scan (main, excluding phase0 audit docs)

| Pattern | Result |
|---|---|
| `@northerncrossgroup.com` | EMPTY |
| `galente` | EMPTY |
| `annette` \| `denise` \| `lea crosby` \| `greg davis` \| `gary hughes` \| `tony galente` \| `maria galente` | EMPTY |
| `auzenvrewgomyzpdfink` | EMPTY |
| `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...{full JWT payload}` | EMPTY |

### Expected residual hits (deferred Phase 1)

| Pattern | Hits | Status |
|---|---|---|
| `@newcoastcollective.com` in production source | 3 (login/reset-password placeholders + email-sender default) | DEFERRED per decision H, documented in CLAUDE.md |
| `New Coast Collective` / `newcoastcollective` in production source | 11 (AI prompts, manifest, layout, queue route) | DEFERRED per decision H |
| `auzenvrewgomyzpdfink` in `docs/phase0-*.md` | ~5 (audit trail quoting what was scrubbed) | INTENTIONAL documentation, excluded via `:!docs/phase0-*` pattern |

### Content parity

| # | Check | Result |
|---|---|---|
| 11 | `package.json` name = `"eve"` | PASS |
| 12 | `README.md` first line = `# EVE` | PASS |
| 13 | All 8 EVE-OS pattern dirs | PASS (hooks, search, memory, services, boot, personality, context, trajectory) |
| 14 | src/ file count = NCC | PASS (242 = 242) |
| 15 | supabase/migrations/ count = NCC | PASS (24 = 24) |

### Phase 0 deliverables

| # | Check | Result |
|---|---|---|
| 16 | `docs/journal.md` committed | PASS |
| 16 | `docs/phase0-blockers.md` committed | PASS |
| 16 | `docs/phase0-vocabulary-inventory.md` committed | PASS |
| 16 | `docs/phase0-pre-push-check.md` committed (round 1 findings) | PASS |
| 16 | `docs/phase0-pre-push-check-v2.md` committed (round 2 findings) | PASS |
| 16 | `docs/phase0-broadened-scan.md` committed (round 3 findings) | PASS |

### Deleted-file absence from HEAD

| File | Status |
|---|---|
| `scripts/backfill-agent-assignments.mts` | gone |
| `scripts/backfill-agent-phone-name.mts` | gone |
| `scripts/backfill-csv-email.mts` | gone |
| `scripts/reset-schema.sql` | gone |
| `scripts/eval-ai.ts` | gone |
| `scripts/eval-email-only.ts` | gone |
| `NCC_EVAL_PLAN.md` | gone |
| `eval-report.json` | gone |

### Dangling reference check

- `scripts/verify-schema.ts:4` has stale doc comment referencing deleted `reset-schema.sql`. Not a programmatic reference. Flagged in CLAUDE.md Phase 1 TODO. Not fixed in round 4 per Tony's "no silent cleanup" constraint.

---

## Known deferred items (intentional, NOT fixed in Phase 0)

These are all documented in `CLAUDE.md` under "Known Phase 1 brand-swap TODOs". Summary:

### MUST SWAP BEFORE FIRST PRODUCTION DEPLOY

1. `public/manifest.json` — app name "NCC Clearinghouse"
2. `src/app/api/health/route.ts` — returns `service: 'ncc-clearinghouse'` publicly
3. `src/app/layout.tsx` — meta description
4. `src/app/login/page.tsx` — email placeholder
5. `src/app/reset-password/page.tsx` — email placeholder
6. `src/app/api/queue/[id]/send/route.ts` — default message subject
7. `src/lib/services/email-sender.ts` — default From address

### Phase 1 vocab swap (Phase 1a-b work)

- 5 AI system-prompt files with brand + SC Lowcountry geography
- Geography references (communities) in prod + test
- `ncc_composite_score` column name + related
- `src/lib/ai/ask-ncc.ts` file rename + content
- CLAUDE.md's Intelligence Layer Architecture section NCC refs
- `docs/intelligence-build-plan.md`
- Test assertions pinning above

---

## Push plan

Since VERDICT = PASS:

```bash
cd /e/eve
git -c safe.directory="E:/eve" remote add origin https://github.com/TAILOREDAIGROUP/eve.git
git -c safe.directory="E:/eve" push --set-upstream origin main
git -c safe.directory="E:/eve" ls-remote origin main
```

Expected: `ls-remote` returns SHA matching local HEAD `f65b3f1`.

## Cost summary

Total session spend: ~$4.50 estimated across 4 rounds of scan + remediation + 2 history rewrites. Over original $3 ceiling for Phase 0 (acknowledged), but justified by scope expansion.

## What round 5 would have looked like (if Step 6 gate had failed)

If `supabase/seed.sql` catch had been a new class rather than same-class-as-deleted-reset-schema, I would have stopped here and reported. Decision was made inline per Tony's "fix and re-scan" directive because seed data with NCC staff is the same pattern as reset-schema data with NCC staff.

The scan is now converging, not expanding. Round 4 caught 1 additional file (seed.sql) compared to round 3's 17. No new classes.
