# EVE

AI business partner for home services owners. Built from NCC Clearinghouse.

## Status

Phase 0, Clone. The codebase is a verbatim copy of NCC Clearinghouse with real estate vocabulary still in place. Vocabulary swap and home-services adaptation happens in Phase 1+.

See `docs/journal.md` for session history and `docs/phase0-blockers.md` for open decisions awaiting Tony's review.

## Inherited from NCC

- Next.js 15 + React 19 + TypeScript
- Supabase (Postgres + Auth + RLS)
- Cloudflare Workers deploy via OpenNext
- 463 + 120 tests across 29+ files (run on Cloudflare Linux, not Windows locally)
- Eight EVE-OS patterns live in `src/lib/`: hooks, search, memory, services, boot, personality, context, trajectory

## Commands

```bash
npm run dev          # Next dev server
npm run build        # next build --turbopack (local only)
npx tsc --noEmit     # Typecheck (Windows-safe green check)
npm run test         # Vitest, run on Linux, not Windows
npm run deploy       # OpenNext build + wrangler deploy (Cloudflare)
```

## Deploy

Via `git push` to main. Cloudflare builds on Linux automatically. Do NOT deploy from Windows locally. Next.js + styled-jsx has a readlink bug on Windows.

## Build Protocol

See `CLAUDE.md` for the canonical build instructions. Current phase is Phase 0. No new features, no vocabulary swaps, no architectural extraction until blockers are resolved.
