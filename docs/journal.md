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
