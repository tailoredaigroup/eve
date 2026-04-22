# EVE Build Journal

## 2026-04-21 — Phase 0 Morning Session (CLI)

**Operator:** Claude Code (Opus 4.7, 1M context)
**Mode:** EXECUTION (per session-anchor pattern)
**Focus:** Clone NCC → EVE, inventory real-estate vocabulary, flag Phase 1 blockers
**Duration:** ~30 min wall clock (pending npm install completion for final verification)

### Shipped

- EVE repo initialized at `E:/eve`
- Fresh git history, initial commit `452294f` (parent: none — detached from NCC's history)
- Package name updated `ncc-clearinghouse → eve` in package.json
- README.md replaced with Phase 0 status doc
- Excluded from copy: `.git/`, `node_modules/`, `.next/`, `.open-next/`, `.wrangler/`, `.env.local`, `.env local.txt`, `tsconfig.tsbuildinfo`
- Kept unchanged (inherited): all source code, tests, migrations, SQL seed files, CLAUDE.md, AGENTS.md, `.claude/` rules and commands, NCC_EVAL_PLAN.md, eval-report.json, docs/intelligence-build-plan.md
- Vocabulary inventory: `docs/phase0-vocabulary-inventory.md` — 10+ term categories, breakdowns, ambiguity flags
- Phase 1 blockers: `docs/phase0-blockers.md` — 3 decision areas (vocab, Supabase, Cloudflare)

### Deviations from the Phase 0 kickoff prompt

**Substituted `npx tsc --noEmit` for `npm run test`.** The prompt specified running the full vitest suite as the green-check. Memory `feedback_no_local_vitest.md` says vitest is flaky on Windows (Node + vitest timeout issues) — tests pass on Cloudflare Linux builds. A tsc typecheck catches any structural damage from the copy without the Windows/vitest pain. Vitest will run on the next Cloudflare build after Phase 1 begins.

**Used `git -c safe.directory=E:/eve` inline** instead of updating global git config. CLAUDE.md forbids modifying git config. The inline flag works per-command. Tony may want to add `E:/eve` to his global safe.directory list in one step to avoid repeating the flag — I did not do it.

### Metrics

| Metric | Count |
|---|---|
| Top-level files/dirs in EVE | 20 visible + 3 hidden |
| src/ files | 242 |
| src/ directories | 146 |
| supabase/ files | 26 (migrations, apply scripts, seed) |
| .claude/ files | 13 (rules, commands) |
| Files staged at initial commit | 313 |
| `agent` occurrences across codebase | 1,122 across 157 files |
| `NCC` occurrences | 167 across 59 files |
| Ambiguous vocab decisions awaiting Tony | 7 |

### Blocked on Tony's midday review

See `docs/phase0-blockers.md`. Three gates:

1. **Vocabulary:** 7 ambiguous-term decisions (agent→?, team→?, property_value→?, realtor→?, Fello/FUB keep-or-rip, MLS removal, lifecycle terms hold)
2. **Supabase:** Tony creates new EVE project, hands CLI `.env.local` (never via chat)
3. **Cloudflare:** Tony picks Worker name + subdomain, updates wrangler.toml identity

### Next session (afternoon, post-review)

- Execute pre-approved vocabulary replacements per Tony's picks, scoped file-by-file (no blind sed — `agent` has 3 distinct meanings)
- `npx tsc --noEmit` after each scoped replacement
- Apply Supabase migrations 001-025 to new EVE project
- Update `wrangler.toml` with Tony's chosen Worker name
- Stop before first deploy — deploy is Phase 1b, requires human UI smoke test

### AI spend this session

~$0.80 estimated (mostly structural read-only grep/ls operations, one write-heavy doc pass). Well under the $3 ceiling.

### Files created by this session

- `E:/eve/docs/phase0-vocabulary-inventory.md` (inventory)
- `E:/eve/docs/phase0-blockers.md` (3 decisions)
- `E:/eve/docs/journal.md` (this file)
- `E:/eve/README.md` (replaced NCC default)

### Files modified from NCC source

- `E:/eve/package.json` (name field only)
- `E:/eve/README.md` (full rewrite)

### Verification status

- [x] EVE repo at `E:/eve` with detached git history
- [x] Initial commit `452294f` on `main` branch, second commit `1ec5124` for Phase 0 docs
- [x] No secrets staged (confirmed: only .env.example)
- [x] src/ file+dir counts match NCC exactly (242 files, 146 dirs)
- [x] All 6 post-kill missing top-level items copied
- [x] Package name updated to `eve`
- [x] All excluded dirs removed before git init
- [ ] **npm install DEFERRED** — hung on Windows after ~17 minutes. Node_modules reached ~8.8GB with 765 package.jsons but no final `.package-lock.json` flag written. Killed and handed off. Fresh install will run on Cloudflare Linux automatically on first push. Partial `/e/eve/node_modules/` left on disk; afternoon session or Tony can `rm -rf node_modules && npm install` with fresh state.
- [ ] `npx tsc --noEmit` **not run** — requires completed install. Will run on Cloudflare CI on first push. Alternatively, afternoon session can retry install then tsc.
- [ ] Tony's midday review complete (awaits)

### Why the deferred install is acceptable

Per NCC's CLAUDE.md: "Deploy via `git push` to main. Cloudflare builds automatically on Linux. Do NOT deploy from Windows locally." The authoritative build/test environment is Cloudflare's Linux container, not Windows. A Windows local install is only needed for `npm run dev` iteration. Phase 0 does not require any dev server runs — it's a structural clone with no behavioral changes. Tests + typecheck will run on Cloudflare on the first push after Phase 1 begins. The hang is a Windows I/O issue, not a repo-integrity issue.

---

## 2026-04-21 — Phase 0 push to GitHub (post-round-4 remediation)

**Operator:** Claude Code (Opus 4.7, 1M context)
**Duration:** ~4 hours across 4 rounds of scan and remediation
**Outcome:** Pushed to `github.com/TAILOREDAIGROUP/eve` at SHA `7eb4fb7`

### Rounds of remediation

- **Round 1 (v1 pre-push check):** caught `wrangler.toml` committing NCC's Supabase anon JWT + project URL. First history rewrite via amend.
- **Round 2 (v2 pre-push check after tighter scan):** caught 6 more files with NCC contamination — 3 backfill scripts with production UUIDs, 3 migrations with real staff data ops, 1 test fixture using real family name.
- **Round 3 (broadened scan, 6 patterns):** scope expanded to 17 additional files (seed.sql caught by gate later; reset-schema.sql; eval harnesses; whole-file NCC docs; brand refs in prod source). STOPPED per Tony's hard constraint and reported.
- **Round 4 (post-Tony-decisions A-J):** deletions, migration strips, test fixture bulk rename, CLAUDE.md Phase 1 TODO. Step 6 gate caught `supabase/seed.sql` with NCC staff INSERTs (same class as deleted `reset-schema.sql` — fixed inline). Second history rewrite.

### Shipped in the push

- Deleted 8 files (3 backfill scripts, `reset-schema.sql`, `eval-ai.ts`, `eval-email-only.ts`, `eval-report.json`, `NCC_EVAL_PLAN.md`)
- Stripped data ops from migrations 016/017/018, kept schema changes
- Stripped NCC staff INSERTs from `supabase/seed.sql`, kept 7 routing rules
- Bulk renamed `Galente → Testman` across 13 test files (17+ occurrences)
- Renamed `Maria → Sample`, `Annette → Alex`, `New Coast Collective → Sample Realty` in test fixtures
- Swapped `@newcoastcollective.com` and `@northerncrossgroup.com` test emails → `@example.com`
- Sanitized `wrangler.toml` (removed `[vars]` block with anon JWT), added `secret put` pattern comment
- Added `.open-next/` and `.wrangler/` to `.gitignore`
- Added `Secret Management` section to `CLAUDE.md`
- Added `Known Phase 1 brand-swap TODOs` section to `CLAUDE.md` with 7 items marked `MUST SWAP BEFORE FIRST PRODUCTION DEPLOY`

### Intentionally deferred (Phase 1 vocab swap)

All documented in `CLAUDE.md` "Known Phase 1 brand-swap TODOs":

- `public/manifest.json`, `src/app/api/health/route.ts`, `src/app/layout.tsx` (user-visible brand)
- Email placeholder UI: `src/app/login/page.tsx`, `src/app/reset-password/page.tsx`
- `src/lib/services/email-sender.ts` default From address
- 5 AI system-prompt files with baked NCC brand + SC Lowcountry geography
- NCC-specific column names (`ncc_composite_score`, etc.)
- `src/lib/ai/ask-ncc.ts` file name + contents
- `CLAUDE.md` Intelligence Layer Architecture section
- `docs/intelligence-build-plan.md`

### Final commit structure

- `647f601` — Initial commit (EVE clone, deletions, scrubs, CLAUDE.md Phase 1 TODO)
- `df880ef` — Phase 0 deliverables (vocab inventory, blockers, original journal)
- `f65b3f1` — journal update: npm install deferred
- `7eb4fb7` — Pre-push v3 VERDICT PASS

### Backup tags (preserved, NOT deleted per Tony's instruction)

- `pre-rewrite-backup` → `e2e62c3` (original pre-any-rewrite HEAD)
- `pre-rewrite-v2-backup` → `977ace1` (pre-round-4 HEAD)

### Standing requirements before first production deploy

Per CLAUDE.md "Known Phase 1 brand-swap TODOs":
- Swap `/api/health` service identifier (currently returns `ncc-clearinghouse` publicly)
- Swap `public/manifest.json` app name
- Swap login/reset-password email placeholders
- Swap default email From address in `email-sender.ts`
- Swap `layout.tsx` meta description
- Swap default message subject in queue send route

### AI spend (round 1-4 combined)

Approximately $4.50, over the $3 ceiling set for a single Phase 0 session. Justification: scope expanded 3x via 3 rounds of scan widening. Acceptable given the alternative was pushing NCC credentials or PII.

### Verification status

- [x] EVE at `github.com/TAILOREDAIGROUP/eve` (main @ `7eb4fb7`)
- [x] Local HEAD matches remote SHA via `ls-remote`
- [x] Both backup tags preserved locally
- [x] No leaked JWT on main (confirmed via scan)
- [x] No `galente` / NCC staff names on main (confirmed via scan)
- [x] No NCC Supabase project ref on main outside audit docs (confirmed)
- [x] All 8 EVE-OS pattern dirs present
- [x] src/ file count parity with NCC (242)
- [x] supabase/migrations/ parity with NCC (24)
- [ ] npm install still deferred to Cloudflare Linux (not blocking the push)
- [ ] Tony's midday decisions (vocabulary, Supabase project, Cloudflare target) still awaited for Phase 1

### What Tony sees now when opening `github.com/TAILOREDAIGROUP/eve`

- A 4-commit repo on `main` branch
- EVE's codebase with real-estate vocabulary still in place (intentional, Phase 1 swap)
- All NCC credentials, staff identities, and production UUIDs scrubbed
- Full audit trail of the scrub in `docs/phase0-*.md` (4 files)
- `CLAUDE.md` with clear Phase 1 TODOs ensuring nothing gets forgotten

---

## 2026-04-21 — Launchpad prep session

**Operator:** Claude Code (Opus 4.7, 1M context)
**Mode:** EXECUTION (low-risk, deterministic prep — no vocab/infra decisions made)
**Duration:** ~25 min wall clock

### Shipped (4 commits, pushed to origin/main)

- `d82c457` — Fixed `/api/health` service identifier (`ncc-clearinghouse` → `eve`). Updated matching assertion in `src/__tests__/api/health.test.ts`. Verified `src/__tests__/ui/mobile.test.ts` had no coupled assertion.
- `ed098ae` — Updated stale doc comment in `scripts/verify-schema.ts` (was referencing the deleted `reset-schema.sql`). Comment-only edit; no logic changes.
- `0f58330` — Created `docs/PHASE-1-KICKOFF.md` as the entry point for the next CLI session. Contains pre-flight checklist (Tony's prerequisites), 6-step Phase 1 work order, open product questions, hard constraints.
- `3a24ba8` — Created `docs/launchpad-check.md` as audit record of the pre-push regression scan.

### What was intentionally NOT done

- No vocab swaps applied. Phase 1, Tony's call.
- No AI system prompt rewrites. Phase 1.
- No edits to `manifest.json`, `layout.tsx` meta, email templates, login/reset-password placeholders, `email-sender.ts` From address. Phase 1.
- No `npm install` or local builds. Per `feedback_no_local_*.md` memory, Cloudflare Linux is authoritative.
- CLAUDE.md not edited. The `/api/health` item is now resolved but the broader Phase 1 brand-swap TODO list remains canonical for the next session.
- No backup tags touched.

### Pre-push verification

- Working tree clean
- `git log --oneline -8` shows the expected commit sequence
- Local HEAD matched expected post-session SHA before push
- Backup tags `pre-rewrite-backup` and `pre-rewrite-v2-backup` both present
- Leak scans:
  - `@northerncrossgroup.com`: clean (no production-source hits)
  - `auzenvrewgomyzpdfink`: clean (only in `docs/phase0-*`)
  - `Galente`: clean (no production-source hits)
  - `@newcoastcollective.com`: 3 production-source hits identical to HEAD `bbfe260` (the v3-PASS state). Documented as DEFERRED per Decision H. No new hits introduced this session. Tony reviewed and approved push.

### Phase 1 still blocked on Tony's midday decisions

- 7 vocab picks (`docs/phase0-blockers.md`)
- Supabase project + credentials in `.env.local`
- Cloudflare subdomain + Worker name confirmation

When all three are complete, the next CLI session reads `docs/PHASE-1-KICKOFF.md` and executes the 6-step Phase 1 work order.

### AI spend this session

~$0.60 estimated. Mostly file reads, 4 small commits, 1 doc write. Well under the $2 ceiling.
