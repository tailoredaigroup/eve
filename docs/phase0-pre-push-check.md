# EVE Phase 0 — Pre-Push Verification

**Generated:** 2026-04-21
**Target remote:** `https://github.com/TAILOREDAIGROUP/eve.git`
**Local HEAD:** `e2e62c3` on `main` (3 commits)

## VERDICT: FAIL — do not push

Two issues block the initial push. One is a real credential leak risk (NCC's Supabase config committed in `wrangler.toml`). The other is a defense-in-depth `.gitignore` gap. Both are fixable in under 10 minutes. Details below.

---

## Check-by-check results

### Structural integrity

| # | Check | Result |
|---|---|---|
| 1 | `pwd` = `/e/eve` | PASS |
| 2 | `git rev-parse --git-dir` = `.git` | PASS |
| 3 | `git branch --show-current` = `main` | PASS |
| 4 | `git rev-list --count HEAD` = `3` | PASS |
| 5 | `git rev-parse --short HEAD` = `e2e62c3` | PASS |
| 6 | `git status --porcelain` is empty | PASS |
| 7 | `git remote -v` is empty | PASS |

### Secrets / credentials

| # | Check | Result |
|---|---|---|
| 8 | Scan for secret patterns | **FAIL** — see below |
| 9 | No `.env.local` or `.env` in git | PASS |
| 10 | `.gitignore` covers build artifacts | **PARTIAL FAIL** — see below |

### Content parity with NCC

| # | Check | Result |
|---|---|---|
| 11 | `package.json` name = `"eve"` | PASS |
| 12 | `README.md` first line = `# EVE` | PASS |
| 13 | All 8 EVE-OS pattern dirs in `src/lib/` | PASS |
| 14 | `src/` file count = NCC (242) | PASS |
| 15 | `supabase/migrations/*.sql` count = NCC (24) | PASS |

### Phase 0 deliverables

| # | Check | Result |
|---|---|---|
| 16 | All 3 Phase 0 docs committed | PASS |

---

## Finding #1: NCC's Supabase credentials committed in `wrangler.toml`

**Severity:** HIGH (credential leak risk + wrong-database hazard)
**Location:** `wrangler.toml:10-12`
**Commit:** `452294f` (initial clone — inherited verbatim from NCC)

```toml
[vars]
NEXT_PUBLIC_SUPABASE_URL = "https://auzenvrewgomyzpdfink.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

The JWT's `ref` claim decodes to Supabase project `auzenvrewgomyzpdfink` — that's **NCC's production project**. The key itself is the `anon` (public) role, not `service_role`, so it's not a catastrophic breach if exposed, but:

1. **Wrong-database hazard:** any EVE dev who clones and runs `wrangler dev` or `npm run deploy` will connect their EVE app to NCC's database. Bugs in Phase 1 vocab swap or migrations could corrupt NCC data. This is the biggest risk.
2. **Info leak:** NCC's project URL and anon key become visible to anyone with repo access.
3. **RLS is the only defense:** Supabase anon keys are safe-to-expose *if* Row-Level Security is correctly configured on every NCC table. A single missing RLS policy on a table becomes a data exfiltration path for anyone with the key.

**Why this slipped past the Phase 0 prune:** the morning block excluded `.env.local` and `.env local.txt` (which had the `service_role` key) but `wrangler.toml` is version-controlled by convention and got copied verbatim. NCC's pattern of putting the anon key in `[vars]` is acceptable for NCC's own repo; it's not acceptable to mirror it into EVE.

### Recommended fix (Tony picks one)

**Option A — Sanitize and rewrite history (recommended, fastest)**

We're only 3 commits in and haven't pushed. The cost to rewrite is near zero.

1. Edit `wrangler.toml` to replace both values with placeholders:
   ```toml
   NEXT_PUBLIC_SUPABASE_URL = "PLACEHOLDER_SET_BY_ENV"
   NEXT_PUBLIC_SUPABASE_ANON_KEY = "PLACEHOLDER_SET_BY_ENV"
   ```
2. Or better: remove the `[vars]` block entirely and document that Cloudflare Workers `vars` get injected at deploy time from wrangler secrets or dashboard env.
3. Use `git commit --amend` on the initial commit to replace it, OR use `git filter-repo --replace-text` to scrub all 3 commits.
4. Re-verify with `git grep "auzenvrewgomyzpdfink" HEAD` — should be empty.
5. Re-run pre-push check, then push.

**Option B — Accept the history, fix going forward**

Since the key is anon (not service_role), accept that NCC's anon key briefly appears in EVE's git history inside a private repo. Add a commit that sanitizes `wrangler.toml`. Risk: anyone who clones EVE and runs `git log -p` sees NCC's anon key. For a private repo with trusted collaborators, this may be acceptable. For any repo that might go public later: not acceptable.

**Option C — Rotate NCC's anon key**

Go to NCC's Supabase project dashboard, rotate the anon key, then either Option A or B. This is the belt-and-suspenders move but requires coordination with any NCC deploys (every NCC instance needs the new key at the same moment).

### My recommendation

**Option A.** Three commits in, no remote yet, trivial to rewrite. Once pushed, rewrite is messy. Do it now.

---

## Finding #2: `.gitignore` missing `.open-next` and `.wrangler`

**Severity:** LOW (defense-in-depth, no current exposure)
**Location:** `/e/eve/.gitignore`
**Current state:** covers `node_modules`, `.next`, `.env.*` (catches `.env.local`), `.env local*`, `*.pem`, `*.tsbuildinfo`

Missing patterns:
- `.open-next/` — generated by `npx @opennextjs/cloudflare` during Cloudflare deploy prep
- `.wrangler/` — generated by `wrangler dev` (local state, deploy metadata)

Neither directory currently exists in the repo (both were pruned in Phase 0). But the first time anyone runs `npm run build:cf` or `wrangler dev` locally, those dirs get created. Without `.gitignore` entries, a `git add -A` would sweep them into a commit.

### Recommended fix

Append to `.gitignore`:
```
# cloudflare workers
.open-next/
.wrangler/
```

Commit with message: `chore: add cloudflare build-artifact paths to gitignore`.

This can be the same commit that sanitizes `wrangler.toml` in Finding #1.

---

## Next steps for Tony

1. Pick option A, B, or C for Finding #1
2. Confirm the `.gitignore` fix for Finding #2
3. Tell the CLI to execute the fix, re-run this verification, and push only if the re-verification is PASS across all 16 checks

## What the CLI has NOT done

- [ ] No push
- [ ] No remote added
- [ ] No history rewrite
- [ ] No deletion of anything
- [ ] No modification of `wrangler.toml` or `.gitignore`

Waiting for Tony's call.
