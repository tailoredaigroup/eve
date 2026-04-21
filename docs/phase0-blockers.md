# EVE Phase 0 — Blockers for Tony's Midday Review

**Generated:** 2026-04-21
**Status:** Phase 0a complete, Phase 0b inventory complete. CLI is stopped and waiting.
**Next block requires all three decisions below.**

---

## Blocker 1 — Vocabulary decisions for ambiguous terms

Review `docs/phase0-vocabulary-inventory.md` for full context. The CLI will NOT execute any find-and-replace until you pick.

### Decisions needed (recommendations in bold)

1. **`agent` (user role) → ?**
   - **Recommendation: `operator`** (matches "home services operator", avoids collision with AI-agent semantics)
   - Alternatives: `owner`, `technician`, `member`, or keep `agent`
   - Decision scope: `AgentRole = 'admin' | 'coordinator' | '?'` + all `agents` tables, endpoints, UI copy
   - Out of scope: `ActorType = 'system' | 'agent'` (internal plumbing, keep as-is)

2. **`team` (hierarchy tier) → ?**
   - **Recommendation: `crew`** (direct home-services vocabulary)
   - Alternatives: `location`, `department`, `branch`, or keep `team`
   - Decision scope: `team_context` table, context layer name, `/api/context/teams/*` endpoints
   - Out of scope: generic "team members" UI copy in settings (keeps as "team")

3. **`property_value` / `property_type` → ?**
   - **Recommendation: `home_value` and `home_type`** (preserves semantics, avoids JS-property confusion)
   - Alternatives: `estimated_job_size`, `residence_type`
   - Decision scope: contact DB columns, composite score, email copy inputs, Fello/FUB parser mappings

4. **`realtor` / `is_realtor` → ?**
   - **Recommendation: `is_field_operator`** (consistent with agent→operator)
   - Alternatives: `is_technician`, `is_licensed`, `is_active`
   - Decision scope: agents table flag, performance view gating, dashboard stats

5. **Fello/FUB importers — keep or rip?**
   - These are real-estate CRM import paths. Home-services lead sources are totally different (Yelp, Google LSA, Angi, direct inquiry, referral).
   - **Recommendation: keep for Phase 1, plan a Phase 2 import-source swap.** Phase 1 vocabulary pass preserves them so tests stay green.
   - Tony: confirm or override.

6. **MLS fields on agent profile page — remove now or Phase 2?**
   - **Recommendation: keep columns, hide UI in Phase 1.** No data loss, cleaner UX.
   - Tony: confirm or override.

7. **`buyer/seller/showing/closing` lifecycle terms — hold?**
   - **Recommendation: hold for Phase 1 home-services lifecycle design.** Don't swap blindly.
   - Tony: confirm or propose a lifecycle map now.

---

## Blocker 2 — Supabase project creation

EVE needs its own Supabase project. Do NOT share with NCC.

### Steps Tony completes manually

1. Go to https://supabase.com/dashboard/projects
2. Click "New Project"
3. Recommended settings:
   - **Name:** `eve` or `eve-prod`
   - **Database Password:** generate strong, save to 1Password
   - **Region:** `us-east-1` (matches Cloudflare Eastern US edge, low latency to NCC's region)
   - **Pricing Plan:** Free tier for Phase 0; upgrade to Pro before shipping to a paying customer
4. Wait for project to provision (~2 min)
5. Grab from Project Settings → API:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (keep server-side only)
6. Create `E:/eve/.env.local` with these values (file is already in `.gitignore` — copied from NCC). Do NOT paste keys in chat.

### Then the CLI applies migrations

Once `.env.local` exists, the CLI will apply migrations 001–025 to the new Supabase project (these are inherited from NCC unchanged — they still use real-estate table names for Phase 0, which is intentional). The vocab swap in Phase 1 will produce new migrations 026+ that rename tables/columns.

**Critical:** do NOT apply NCC's migrations to a Supabase project that already contains NCC data. This is a FRESH EVE-only project.

---

## Blocker 3 — Cloudflare deployment target

EVE needs its own Cloudflare Workers deployment. Do NOT overlap with NCC's.

### Steps Tony completes manually

1. Go to https://dash.cloudflare.com
2. If EVE uses a new Cloudflare account or the same one as NCC, decide first. Same-account is fine — isolation is at the Worker level.
3. In Workers & Pages, decide the Worker name. Recommended: `eve-app` or `eve-prod`.
4. Subdomain plan:
   - **Recommendation:** `app.teameve.com` — matches the existing www.teameve.com brand (per memory: EVE OS was Vercel-deployed at www.teameve.com; this Phase 0 is the Cloudflare rebuild)
   - Alternative: `eve.teameve.com` (redundant), or new domain entirely
5. DNS: point the chosen subdomain at Cloudflare via CNAME or directly on a CF-managed zone.
6. Generate or reuse Cloudflare API token with Workers deploy permissions. Save to `.env.local` as `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

### Then the CLI updates wrangler.toml

Once Tony confirms the Worker name and subdomain, the CLI will diff `wrangler.toml` from NCC's and swap:
- `name = "ncc-clearinghouse"` → `name = "eve-app"` (or chosen name)
- Routes, if set in the current wrangler.toml
- Any `compatibility_date` bumps if needed

**Critical:** the current `wrangler.toml` in EVE still says NCC. The CLI will NOT deploy anything until Tony approves the new identity.

---

## Session end protocol

When Tony has given decisions on all three blockers, the next CLI session:

1. Reads this doc for decisions
2. Executes Phase 1a: vocabulary replacements per Tony's picks
3. Runs `npx tsc --noEmit` after each scoped replacement to catch breakage
4. Sets up Supabase project via `.env.local`
5. Updates `wrangler.toml`
6. Does NOT deploy yet — deploy is Phase 1b after a human UI smoke test

---

## What Tony should NOT decide right now

- Home-services lifecycle stages (prospect → quoted → scheduled → completed → invoiced → reviewed). That's a Phase 2 product decision and needs real customer conversations.
- Which home-services lead sources to integrate. That's Phase 2+.
- Feature cuts (which NCC features survive into EVE). Phase 1 keeps everything, Phase 2 prunes.
- Pricing model, onboarding flow, marketing site. All downstream of Phase 1.
