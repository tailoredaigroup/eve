# EVE Phase 0 — Vocabulary Inventory

**Generated:** 2026-04-21
**Source repo:** E:/ncc-clearinghouse (HEAD at clone)
**Scope:** every real-estate term that needs review before Phase 1 can begin
**Exclusions:** node_modules, .next, .open-next, .wrangler, package-lock.json (dependency noise)

This inventory is the input to Tony's midday Phase 0 review. No code changes have been applied to EVE yet. The sections below break down by term, flag ambiguity, and propose replacements. Tony's decisions feed `docs/phase0-blockers.md` and the afternoon build block.

---

## High-level counts

| Term | Occurrences | Files | Status |
|---|---|---|---|
| `agent` (all cases) | 1,122 | 157 | **AMBIGUOUS** — three distinct meanings |
| `NCC` / `ncc` | 167 | 59 | Codename, replace with EVE |
| `property` / `properties` | 154 | 26 | **AMBIGUOUS** — real-estate vs JS object props |
| `Nat` / `nat` | 95 | 25 | Keep (EVE keeps Nat as the AI agent name) |
| `open house` / `open_house` | 79 | 21 | Home-services equivalent needed |
| `brokerage` | 57 | 11 | Straightforward → `company` |
| `team` | 33 | 15 | **AMBIGUOUS** — real-estate team vs generic UI |
| `realtor` | 30 | 23 | Role/flag, needs home-services equivalent |
| `buyer/seller/showing/closing` | 26 | 9 | Lifecycle terms, need home-services map |
| `listing` | 24 | 13 | Lifecycle term, home-services equivalent needed |
| `MLS` | 8 | 4 | Replace or remove (no direct home-services equivalent) |
| `homeowner` + variants | 4 | 2 | Already home-services-friendly, possibly keep |
| `commission` | 0 | 0 | None (good — no real-estate comp model) |

---

## Unambiguous — pre-approved for Phase 1 replacement

### `brokerage` → `company` (57 occurrences, 11 files)

Replace everywhere. Examples:

```
src/lib/context/loader.ts:21:  // Layer 1: Brokerage context
src/lib/context/loader.ts:30:    name: 'brokerage',
src/__tests__/context/hierarchical-context.test.ts:127:  expect(result).toBe('[BROKERAGE]\nOnly brokerage');
src/app/api/context/brokerage/route.ts       (file path rename needed)
supabase/migrations/024_hierarchical_context.sql:15:  brokerage_context TABLE
```

**Breadth:** source code, tests, SQL migration, API route path. A DB table rename (`brokerage_context → company_context`) will require a new migration in Phase 1, not an in-place edit to `024_hierarchical_context.sql`.

### `NCC` / `NCC Clearinghouse` → `EVE` (167 occurrences, 59 files)

The codename itself. Replace in:
- UI: login page heading, sidebar, layout title, reset-password page, onboarding welcome, ncc-logo component
- System prompts: `src/lib/ai/ask-ncc.ts` ("You are Natalie (Nat for short), the AI assistant inside NCC Clearinghouse")
- Code comments and internal references
- Database types file header
- Composite score engine label
- Wrangler.toml, package.json

**File rename required:** `src/lib/ai/ask-ncc.ts → src/lib/ai/ask-eve.ts` (and its test). Same for `src/components/ui/ncc-logo.tsx → eve-logo.tsx`.

Examples:
```
src/app/layout.tsx:16:  title: "NCC Clearinghouse",
src/app/layout.tsx:22:  title: "NCC",
src/app/login/page.tsx:120: NCC Clearinghouse
src/lib/ai/ask-ncc.ts:21: `You are Natalie (Nat for short), the AI assistant inside NCC Clearinghouse...`
```

### `commission` (0 occurrences)

None. No real-estate comp model in NCC. Clean slate for home-services service-call pricing.

---

## Ambiguous — needs Tony's judgment

### `agent` (1,122 occurrences, 157 files) — THREE distinct meanings

This is the single largest vocabulary decision in EVE. `agent` appears in three unrelated senses throughout the codebase.

**Meaning 1 — user role (real estate agent):**
```
src/types/database.ts:4: export type AgentRole = 'admin' | 'coordinator' | 'agent';
src/lib/services/agents.ts: (226+ references to agent records, profiles, assignments)
src/app/api/agents/*: REST endpoints for agent CRUD
src/app/dashboard/agents/[id]/profile/page.tsx: agent profile editor
```

**Meaning 2 — actor type in event sourcing (who did the DB mutation):**
```
src/types/database.ts:304: export type ActorType = 'system' | 'agent';
src/types/database.ts:323: export type ContextNoteEntityType = 'contact' | 'agent';
```
Here "agent" means "a human user took this action, not the system/cron". Internal plumbing, not user-facing.

**Meaning 3 — the AI agent (Nat):**
Rare. Most Nat references use "Nat" or "Natalie". A few `.claude/rules/` docs and internal comments reference "the agent" meaning Nat. Low count.

**Candidate replacements for Meaning 1 (the user role):**

| Candidate | Pros | Cons |
|---|---|---|
| `operator` | Industry-standard for home services. Matches "field operator", "shop operator". Short. | Slightly impersonal. |
| `owner` | Direct match for the target persona (home services business owner). | Overloaded with DB/data ownership concepts. Could collide with RLS. |
| `technician` / `tech` | Accurate for the on-the-ground role. Matches service industry vocabulary. | Doesn't fit admin or office staff. |
| `member` | Generic, safe, matches "team member". | Too vague — loses meaning. |
| `agent` (keep it) | Zero cost. Home services uses "service agent" and "booking agent" occasionally. Also: AI-native companies are normalizing "agent" to mean AI, so `AgentRole='agent'` reads strangely. | Retains real-estate connotation. Risk of perceived copy-paste. |

**Recommendation:** `operator`. Matches the CLAUDE.md positioning of EVE as "AI business partner for home services owners" — the owner runs the business, their "operators" are the field techs and office staff who execute work. `AgentRole = 'admin' | 'coordinator' | 'operator'` reads cleanly.

**Caveat:** Meaning 2 (`ActorType`) and Meaning 3 (AI references) would stay as-is. A blanket find-and-replace on `agent` would break these. Phase 1 vocabulary swap must be AST-aware or scoped file-by-file, not a blind sed.

### `team` (33 occurrences, 15 files) — real-estate team vs generic "team members" UI

Used in two senses:

**Sense 1 — the middle tier of hierarchical context** (a real estate team inside a brokerage):
```
supabase/migrations/024_hierarchical_context.sql: team_context TABLE
src/lib/context/loader.ts: team context layer (1000 chars)
src/app/api/context/teams/route.ts
src/__tests__/context/hierarchical-context.test.ts: { name: 'team', content: ... }
```

**Sense 2 — generic UI copy:**
```
src/app/dashboard/settings/page.tsx: "team fetch failed", "team members", "Failed to load team"
src/app/signup/page.tsx: "Contact your team lead to get access"
```

**Candidate replacements for Sense 1 (the middle hierarchy tier):**

| Candidate | Pros | Cons |
|---|---|---|
| `crew` | Direct home-services vocabulary. A "crew" is the classic field team unit. | Implies physical field work — may exclude office staff. |
| `location` | Matches multi-location home services businesses. | Not all single-location businesses need this tier. |
| `department` | Works for larger operations. | Corporate-feeling for small-biz users. |
| `branch` | Common in plumbing/HVAC franchise models. | Franchise connotation. |
| Keep as `team` | Generic, already everywhere. No rename cost. | Loses home-services color. |

**Recommendation:** `crew` for the hierarchy tier (the schema and context layer). Sense 2 generic UI copy stays as "team" since it's already generic English.

### `property` (154 occurrences, 26 files) — real-estate property vs JS object property

`property_value`, `property_type`, and "Palmetto Bluff property" usage is real estate. But `Property` in type signatures, Zod parsing, etc. is JS object property — must not be replaced.

**Real-estate-specific columns to rename:**
- `property_value` (numeric column tracking home value, used in composite score)
- `property_type` (enum: single-family, condo, etc.)
- `avgPropertyValue` in email copy inputs

**Home-services equivalents:**
| NCC column | Candidate EVE meaning |
|---|---|
| `property_value` | `home_value` OR `estimated_job_size` OR remove |
| `property_type` | `home_type` (still useful for service targeting — single-family vs condo drives service needs) |
| "community/property" in email copy | `service area/home` |

**Recommendation:** `home_value` and `home_type` preserve the data while using home-services vocabulary. Avoid generic `property_*` names to prevent JS-property confusion.

### `realtor` (30 occurrences, 23 files) — flag + feature gating

Used as:
- `is_realtor` boolean column on agents (distinguishes licensed realtors from admin/coordinator staff)
- `realtor_com` lead source
- UI: "Charleston Trident Association of Realtors" placeholder
- Service gating: "Only show realtors on performance views"

**Home-services equivalent:**
The underlying concept is: "is this user a licensed practitioner who can be assigned to customer-facing work?" That's `is_licensed` or `is_technician` in home services. But the semantics differ — a licensed HVAC tech isn't quite the same as a licensed realtor.

**Candidate:**
- `is_field_operator` — matches operator recommendation above
- `is_technician` — more specific
- `is_active` — weakest, loses the licensing semantics

**Recommendation:** `is_field_operator`. Consistent with the `agent → operator` decision.

### `listing` (24 occurrences, 13 files) — lead lifecycle concept

Used as:
- `listing_price`, `listing_signed` (Fello/FUB import mappings)
- `expired_listing` (a tag/lead-category indicating a seller whose home didn't sell)
- UI: "expired listing" tags

**Home-services context:** "listing" has no direct parallel. Closest concept is a "job" or "quote". `expired_listing` → lost/stale quote? Cancelled service request?

**This one is harder and Fello/FUB importers are real-estate-specific lead sources.** Tony's call: do we even keep Fello/FUB importers in EVE, or rip them out in Phase 1 and replace with home-services lead sources (Yelp, Google Local Services, Angi, direct inquiry)?

---

## Straight removals (no equivalent)

### `MLS` (8 occurrences, 4 files)

MLS (Multiple Listing Service) has no home-services equivalent. The form fields ("MLS ID", "MLS Board") on `src/app/dashboard/agents/[id]/profile/page.tsx` can be removed in Phase 1 or repurposed (e.g., license number + state board). Migration `018_is_realtor_flag.sql` references MLS.

**Recommendation:** Remove MLS fields from the agent profile form. Keep the columns in the DB until migration 018 is revisited — don't alter production DB during Phase 1 vocab swap.

### `buyer` / `seller` / `showing` / `closing` (26 occurrences, 9 files)

All home-purchase lifecycle. `open_house`, `expired_listing`, `listing_signed` etc. are lead-source / stage taxonomy.

**Home-services equivalents (Tony to decide):**
- `buyer/seller` → `prospect/customer`? Or remove entirely since home services doesn't have this asymmetry.
- `showing` → `site_visit` / `estimate_appointment`
- `closing` → `job_completed` / `invoice_paid`

---

## Files that are entirely real-estate-specific

These files will likely need heavy rewrites or deletion in Phase 1, not just vocabulary swaps. Flagging them so they aren't touched in a blind sed pass:

- `src/lib/importers/fub-parser.ts` — Follow Up Boss CRM parser (real-estate CRM)
- `src/lib/importers/fello-parser.ts` — Fello is a real-estate lead platform
- `src/lib/importers/open-house-parser.ts` — open house guest sheet parser
- `src/__tests__/importers/*` — all tests for above
- `NCC_EVAL_PLAN.md` — NCC-specific eval plan
- `eval-report.json` — NCC-specific evaluation output
- `docs/intelligence-build-plan.md` — references NCC specifics

---

## Recommendations summary (for Tony to approve)

| Term | Proposed replacement | Confidence |
|---|---|---|
| `brokerage` → `company` | direct | HIGH |
| `NCC` / `NCC Clearinghouse` → `EVE` | direct | HIGH |
| `Nat` / `Natalie` | unchanged | HIGH |
| `agent` (user role) → `operator` | AST-scoped | MEDIUM — Tony's call |
| `agent` (ActorType) | unchanged | HIGH — internal, not user-facing |
| `team` (hierarchy tier) → `crew` | direct | MEDIUM — Tony's call |
| `team` (generic UI) | unchanged | HIGH |
| `property_value` → `home_value` | column rename | MEDIUM — Tony's call |
| `property_type` → `home_type` | column rename | MEDIUM — Tony's call |
| `realtor` / `is_realtor` → `is_field_operator` | flag rename | MEDIUM — Tony's call |
| `listing` (Fello/FUB) | hold pending Fello/FUB importer decision | LOW |
| `MLS` | remove from form | MEDIUM |
| `buyer/seller/showing/closing` | hold for Phase 1 lifecycle design | LOW |

All MEDIUM/LOW items sit in `docs/phase0-blockers.md` awaiting midday review.
