# EVE Phase 0 — Pre-Push Verification v2 (post-remediation attempt)

**Generated:** 2026-04-21
**Target remote:** `https://github.com/TAILOREDAIGROUP/eve.git`
**Local HEAD:** `977ace1` on `main` (3 commits, rewritten from `452294f/1ec5124/e2e62c3`)
**Backup tag:** `pre-rewrite-backup` → `e2e62c3` (original pre-rewrite HEAD preserved)

## VERDICT: FAIL — still do not push

v1's wrangler.toml leak has been fully scrubbed from history. BUT the broader secret scan in v2 revealed **six additional files** carrying NCC-specific data that the v1 spec did not catch. Each one is a real push-blocker by the same logic that caught the wrangler.toml leak. Details below.

---

## What was fixed since v1

### History rewrite — SUCCESSFUL

- Backup tag created: `pre-rewrite-backup` preserves original 3-commit history at `e2e62c3`
- Stashed working-tree edits (wrangler.toml, .gitignore, CLAUDE.md)
- Saved commits 2+3 as format-patch → `/tmp/eve-docs-commits.patch`
- Reset to `HEAD~2` (original commit 1)
- Popped stash to restore clean edits
- Amended commit 1 → new SHA `4e38f53`
- Applied patches for commits 2+3 → new SHAs `230d27e` and `977ace1`
- Result: `main` has 3 clean commits; the leaked wrangler.toml values exist only on the orphaned pre-rewrite-backup tag.

### Verification

Scan of `main` HEAD for the leaked JWT: **empty**. ✅
Scan of `main` log for leaked JWT: **empty**. ✅
Scan of `main` HEAD for leaked project URL `auzenvrewgomyzpdfink`: **NOT empty** — see below.

### Working-tree changes now in commit 1

| File | Change |
|---|---|
| `wrangler.toml` | `[vars]` block replaced with comment explaining `wrangler secret put` pattern |
| `.gitignore` | added `.open-next/` and `.wrangler/` |
| `CLAUDE.md` | new `## Secret Management` section |

---

## What v1 missed — new findings

### Finding #3: Three backfill scripts contain NCC's Supabase URL + agent UUIDs + staff names

**Severity:** HIGH — same class of leak as Finding #1, plus PII
**Files:**
- `scripts/backfill-agent-assignments.mts`
- `scripts/backfill-agent-phone-name.mts`
- `scripts/backfill-csv-email.mts`

**Contents in each:**
- Hardcoded NCC Supabase URL: `const SUPABASE_URL = 'https://auzenvrewgomyzpdfink.supabase.co';`
- Reads `SUPABASE_SERVICE_ROLE_KEY` from env — if a `.env.local` ever contains NCC's service role key (even in future dev), these scripts get full DB access to NCC
- `AGENT_MAP` dict with 5-7 real NCC agent names mapped to real production UUIDs, e.g.:
  ```
  'tony galente': 'b7ece808-d451-48f6-87f3-d7a7f6ef7221',
  'maria galente': 'a0ae3769-3549-4189-ae9a-2c2ac9b697d5',
  'annette bryant': '2717e58c-aaed-4d87-b725-98996b0ffcbe',
  ```

**Why these exist in the clone:** these are one-time data migration utilities that ran once during NCC's production backfill. They serve zero function in EVE — a home services business has no relationship to NCC's real estate staff.

**Recommended fix: DELETE all three files.**

Not scrub. Delete. They have no reason to live in EVE's codebase.

```
git rm scripts/backfill-agent-assignments.mts
git rm scripts/backfill-agent-phone-name.mts
git rm scripts/backfill-csv-email.mts
```

### Finding #4: Three SQL migrations contain NCC-specific data operations

**Severity:** HIGH — production UUIDs + emails + phone numbers of real NCC staff, plus data-migration logic that would fail or misbehave against an EVE fresh DB
**Files:**
- `supabase/migrations/016_backfill_agents_and_profiles.sql`
- `supabase/migrations/017_coordinator_role.sql`
- `supabase/migrations/018_is_realtor_flag.sql`

**Contents:**

Migration 016 inserts real staff with real contact info:
```sql
INSERT INTO agents (first_name, last_name, email, phone, role, is_active)
VALUES
  ('Greg', 'Davis', 'greg.davis@northerncrossgroup.com', '843-473-5225', 'agent', true),
  ('Gary', 'Hughes', 'gary.hughes@northerncrossgroup.com', '276-451-0015', 'agent', true)
```
…plus multiple UPDATEs keyed on specific NCC agent UUIDs.

Migrations 017 and 018 are data updates keyed on those same UUIDs (Lea Crosby, Tony Galente, Maria Galente, etc.).

**Why they exist:** they were one-time production migrations for NCC's specific agent roster. They also contain structural changes (adding the `coordinator` role check, adding the `is_realtor` column) that later migrations may depend on.

**The twist:** these are hybrid schema+data migrations. Deleting them breaks the schema chain. Running them against EVE's fresh Supabase would create NCC-staff user records in EVE's DB, including Tony and Maria Galente as agents in a home services business they're not part of.

**Recommended fix:** split each migration into two parts, or strip the data operations while keeping the schema ALTERs.

Minimum viable fix (keeps schema chain intact, removes NCC-specific data):

- **016:** reduce to a no-op or skeleton. The schema changes in 016 are just backfill UPDATEs, so deleting the body and keeping a placeholder comment is safe.
- **017:** keep only the `DROP/ADD CONSTRAINT` lines (the role enum extension). Delete all `UPDATE agents SET role = 'coordinator' WHERE id = '...'` and related UUID-keyed data ops.
- **018:** keep only the `ALTER TABLE agents ADD COLUMN is_realtor` line. Delete the UPDATEs that flip the flag for specific NCC UUIDs.

This is not a one-line fix. It needs a careful pass. Tony's call on whether to do it now or defer to Phase 1 vocab swap (which will touch these migrations anyway).

### Finding #5: Test fixture uses real staff name

**Severity:** LOW — real first+last name paired with fake contact info
**File:** `src/__tests__/importers/open-house-parser.test.ts:9`

```
Maria Galente,maria@example.com,843-555-0100,123 Main St,Interested in 3BR
```

Email is `@example.com` (explicitly fake), phone is `555-0100` (always-fake prefix). Only the name is real.

**Recommended fix:** replace with a clearly-fake test persona, e.g.:
```
Jane Smith,jane@example.com,843-555-0100,123 Main St,Interested in 3BR
```

---

## Current repo state

| Property | Value |
|---|---|
| Branch | main |
| Commit count | 3 |
| HEAD SHA | 977ace1 |
| Backup tag | `pre-rewrite-backup` → `e2e62c3` (original pre-rewrite) |
| Remote | not added |
| Working tree status | clean except untracked `docs/phase0-pre-push-check.md` from v1 |
| Leaked JWT in any commit | ❌ GONE from main, still on backup tag |
| Leaked project URL in any commit | ⚠️ STILL PRESENT in scripts/ and migrations/ on main |
| Real NCC staff names in any commit | ⚠️ STILL PRESENT in scripts/, migrations/, one test |

---

## What Tony must decide before push can proceed

**A. Scripts — DELETE or rewrite?**
Recommendation: delete. Three scripts, zero value in EVE.

**B. Migrations — strip data ops or leave for Phase 1?**
Two options:
- B1: strip NCC-specific UPDATE/INSERT data now; keep schema changes. ~15 min of careful SQL editing.
- B2: leave as-is for Phase 1 vocab swap, accept that git history contains NCC staff info when pushed. Acceptable only if the private repo's audience is trusted and Phase 1 will rewrite these migrations anyway.
Recommendation: B1. Phase 1 will still rewrite, but B1 stops the bleeding now.

**C. Test fixture — rename now or Phase 1?**
Recommendation: rename now. Takes 10 seconds.

**D. After fixes: rewrite history again, or new commit on top?**
Two options:
- D1: another round of amend-rebuild to scrub from history (same pattern as this round).
- D2: just a new "chore: sanitize NCC-specific references" commit on top. Git history shows NCC names briefly appeared and were scrubbed; acceptable for private repo.
Recommendation: D1 — same logic as wrangler.toml. Once it's in history and pushed, it's burned.

---

## What the CLI did NOT do

- [ ] No push
- [ ] No remote added
- [ ] No deletion of scripts
- [ ] No edits to migrations
- [ ] No edits to test fixtures
- [ ] No journal update (will do after Tony's call)

Waiting for Tony's decision on A, B, C, D.

## Cost so far this session

~$1.80 estimated across both verification rounds. Well under ceiling.
