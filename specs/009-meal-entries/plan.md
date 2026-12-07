# Implementation Plan: Meal Entries and Quick Re-add

**Branch**: `009-meal-entries` (worktree branch `worktree-009-meal-entries`) | **Date**: 2026-12-07 | **Spec**:
[spec.md](./spec.md)

**Input**: Feature specification from `/specs/009-meal-entries/spec.md`

**Builds on**: feature 008 (calorie goal, draft PR #10), which takes IndexedDB v3, export format 2 and the
`calorieGoal` record type. This feature uses IndexedDB v4 and export format 3 (tasks.md T001).

## Summary

A meal becomes one log entry that holds its foods. Whatever is confirmed in one action (an AI estimate, a manual
list or a re-added meal) is saved as one entry in one meal category (Clarification Q1 = A). Recent meals with two
or more foods appear on Today, and re-adding one takes 2 interactions, with no AI request, and works offline.

- **Storage.** The foods are an `items` array (1–30) **inside the entry record**. On the server that is one row
  in `macro_data.log_entries` with a new `items jsonb` column. On the device it is one record in `entries`.
  007's sync, last-writer-wins, history, restore and tombstone rules work per record, so a meal syncs and
  resolves as one unit with no protocol change
  ([R1](./research.md#r1-where-a-meals-foods-live-fr-001-fr-018)).
- **Record schema v2.** Entries and versions drop the top-level `quantity`, `macros`, `source` and
  `savedFoodId`, which move onto each item. The server converts v1 pushes from stale tabs to one-item meals.
  Outdated devices fail their pull loudly rather than corrupt a meal
  ([R2](./research.md#r2-record-schema-v2-and-outdated-devices-fr-018-fr-019)).
- **Totals.** Never stored. `entryTotal` = Σ items, used everywhere `entry.macros` was
  ([R3](./research.md#r3-meal-totals-are-always-computed-fr-003-sc-002-principle-ii)).
- **Migration.** Expand now, contract later. The server adds and back-fills `items`, and a temporary trigger
  keeps the previous app version working during the migrate-then-deploy window. The device moves to IndexedDB
  v4, rewriting entries in place with no re-upload. Old columns are dropped in a later release
  ([R4](./research.md#r4-migrating-existing-data-fr-019-sc-006)).
- **Recent meals.** Derived on the device from synced entries (newest first, one per meal signature), so every
  device shows the same list with no new record type
  ([R6](./research.md#r6-recent-meals-fr-011-fr-012)).
- **Re-add.** `reAddMeal` copies name and items, which keep their sources and saved-food links, to a new entry
  on today. Foods can be removed or rescaled first
  ([R7](./research.md#r7-re-adding-a-meal-fr-013-to-fr-017)).
- **Push batching** now also splits by size (~240 KiB), so a backlog of large meals never hits the 256 KiB cap
  ([R9](./research.md#r9-record-size-and-push-batching)).
- **Meal chosen up front** (User Story 5, owner feedback). A Breakfast / Lunch / Dinner / Snacks choice tops the
  composer, pre-selected from new time windows (Lunch until 4 pm, Dinner from 4 pm, closing 007's 3–5 pm Snacks
  gap). Every confirm step pre-fills from it. It's in-memory screen state, so nothing is stored or synced
  ([R15](./research.md#r15-choosing-the-meal-in-the-composer-us5-fr-023-to-fr-028)).
- **UI.** One Meal field and name on the estimate card, "Add another food" in Manual, one row per meal, a meal
  editor, a Recent meals row and a re-add sheet ([ui-meals.md](./contracts/ui-meals.md)).

## Technical Context

**Language/Version**: C# 14 / .NET 10 backend. TypeScript 6.0 (strict) and React 19 frontend. Unchanged.

**Primary Dependencies**: Unchanged: ASP.NET Core Minimal APIs, Npgsql / EF Core (migrations), `idb`, `zod`,
`vite-plugin-pwa`. **No new packages** ([R13](./research.md#r13-dependencies-principle-v)).

**Storage**:
- Server: Supabase PostgreSQL, `macro_data.log_entries` and `entry_versions`.
  - **Added**: `items jsonb` (1–30 items) and its checks, plus the temporary legacy trigger.
  - **Old food columns**: nullable and no longer used. A later release drops them.
- Client: per-user IndexedDB moves to schema **v4** (after 008's v3). Entries and versions are rewritten to record v2. There are
  no new stores.
- See [data-model.md](./data-model.md).

**Testing**:
- Backend: xUnit + `WebApplicationFactory` against local PostgreSQL 17 as the least-privilege role, covering:
  - migration back-fill, the expand-window trigger, and Down refusing multi-item rows
  - v2 validation and v1 conversion through the shared vectors
  - last-writer-wins and restore on whole meals
  - the sentinel name inside an item never reaching logs or audit
- Frontend: Vitest + fake-indexeddb for the v3→v4 migration, repositories, `listRecentMeals` and push
  batching. The pure domain functions are in the 100%-coverage nutrition gate. React Testing Library for the
  card, manual list, rows, meal editor, re-add sheet and recent meals.
- Playwright e2e: a 3-food meal shown as one row, re-add in 2 interactions on the next day (clock controlled),
  offline re-add, and two contexts on one account.

**Target Platform**: Unchanged: modern desktop and mobile browsers (PWA), Linux Azure App Service B1, single
instance.

**Project Type**: Web application (existing React SPA + ASP.NET Core API).

**Performance Goals**:
- Re-add in < 10 s and ≤ 3 interactions (SC-001). Locally it is one IndexedDB transaction, under 50 ms.
- `listRecentMeals(5)` < 50 ms on a device with a year of history (bounded scan: R6).
- The IndexedDB v4 migration converts a year of history (about 2,500 entries + versions) in < 2 s in the upgrade
  transaction.
- Sync freshness is unchanged from 007 (< 10 s p95).

**Constraints**:
- No stored totals.
- A meal and its foods sync as one record.
- The migration must keep the previous app version working (docs/deploy.md §3).
- Logging stays local-first.
- Food data never appears in logs.
- Push ≤ 200 changes and ≤ 256 KiB (unchanged server caps).

**Scale/Scope**:
- < 20 accounts, about 5–10 meals per user per day.
- 0 new endpoints, 1 changed record type, 1 server migration (+1 deferred), 1 device migration.
- 1 new sheet (re-add), 1 extended editor (meal editor), and changes to the card, manual form, day rows, Today
  and Recent.

No NEEDS CLARIFICATION remains. R1–R14 resolve storage, compatibility, totals, migration, meal boundaries, recent
meals, re-add, quick picks and history, batching, bounds, export, UI, dependencies and security.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Checked against constitution **v3.0.0**.

| Principle | Gate | Status |
|---|---|---|
| **I. Test-First** | Each behavior above gets a failing test first: the pure meal functions, the v3→v4 migration, the server migration and its expand-window trigger, the v1 conversion, validation vectors, recent meals, batching, each UI state, and e2e re-add. `/speckit-tasks` must put every test before its implementation. | ✅ Planned |
| **II. Correct Nutrition Math** | `entryTotal`, `reAddMeal` (scaling through the existing `scaleMacros`), `defaultMealName`, `mealSignature` and the manual meal state are pure functions with no I/O. They join the 100% line and branch coverage gate. Reference values: the spec's 540 kcal / 12 g meal (contract example), one item, and 30 items. Property tests: day total = Σ meal totals = Σ items. Invalid input (empty items, negative amounts) throws. No totals are stored, and rounding stays at display. | ✅ |
| **III. Synced, Offline-Capable Data** | | |
| ‣ Ownership and scoping | Same tables, same `(user_id, id)` keys, RLS and grants. | ✅ |
| ‣ Single storage abstraction | Recent meals and re-add go through `entryRepository` and `LogService`. The UI never touches IndexedDB. | ✅ |
| ‣ Stable IDs, timestamps, deletions recorded | The entry keeps its ID, and items are values inside it. Deletes are per meal (tombstones scrub `items`). | ✅ |
| ‣ Deterministic conflicts | Unchanged record-level last-writer-wins and the restore table. A meal is one record, so a mixed meal cannot happen (tested). | ✅ |
| ‣ Offline kept and synced | Re-add, edit and manual meals are local writes plus outbox. Status indicator is unchanged. | ✅ |
| ‣ Versioned schemas, tested migrations | Record schema v2. IndexedDB v4 migration and the EF `MealEntries` migration (Up, Down, expand window), all tested. The contract migration comes later. | ✅ |
| ‣ Server validates, all or nothing | Item bounds and the 1–30 count in `SyncValidator` and DB checks, from shared vectors. One bad item rejects the request. | ✅ |
| ‣ Removal and backups | Unchanged cascade. `items` lives in the same rows. | ✅ |
| ‣ Export | Export format 3 includes items (R11). | ✅ |
| **IV. Fast Logging** | The composer's meal choice is pre-selected, so it adds no interaction, and as a radio group it adds at most one Tab stop. Re-adding a meal takes 2 interactions. Logging a multi-food estimate is unchanged (one Meal field, still pre-filled). Single-food logging is unchanged. Works at 360 px with 44 px targets, by touch and keyboard. Today's totals stay visible. | ✅ |
| **V. Simplicity** | No new packages, endpoints, record types or stores. Recent meals are derived. The meal name uses a comparison rule rather than a flag. The expand/contract migration and the legacy trigger are recorded under Complexity Tracking. | ✅ See Complexity Tracking |
| **VI. AI Lookup** | The estimate flow and its validation are unchanged. Items keep `source`, so "saved data records that it came from AI" holds per food. Re-adding sends nothing to the AI, and only the food query is ever sent. | ✅ |
| **VII. Security & Auth** | No new endpoints, roles, secrets, third parties or data categories. Larger records are bounded (30 items, per-item bounds, push caps). JSON is validated strictly and bound as a parameter. Food names inside `items` are covered by the no-logging rule and the sentinel scan. Threat model delta below. | ✅ |
| **Tech Constraints: Cross-device** | Covered by R1/R2/R4/R6: meals sync as one record, recent meals are derived identically on each device, and offline and conflict behavior is inherited from 007. | ✅ |
| **Governance** | This feature doesn't change authentication, authorization or external calls. It changes the shape of data already exposed. A `/security-review` pass on the diff before merge is enough. The ASVS L2 results from 007 stand. | ✅ Planned |

**Gate result (pre-research)**: PASS.

**Post-design re-check (after Phase 1)**: PASS.
- The data model keeps every key, RLS policy and grant.
- The contract adds no endpoint or user field.
- Totals stay derived.
- The migration keeps the previous app version working.
- The device migration writes no outbox items, so devices don't re-upload their whole history.

### Threat model delta (Principle VII; baseline 007 threat model)

The assets and trust boundaries are unchanged. New or changed threats:

| # | Threat (OWASP) | Mitigation | Residual risk |
|---|---|---|---|
| M1 | Oversized or deeply nested `items` exhaust server memory or storage (A04/A05) | StrictJson with depth limits, 30-item cap, strict item shape with per-field bounds, a database length check, and the existing 256 KiB and 200-change push caps and per-user rate limit | Low |
| M2 | A crafted item smuggles extra fields or bypasses bounds through jsonb (A03/A04) | `additionalProperties: false` on items, checked by the validator before storage. Parameterized SQL with the JSON bound as one value, never concatenated. Vectors cover extra keys and every bound | Low |
| M3 | An outdated device corrupts a meal by pushing a single-food copy back (A04, integrity) | v2 removes the top-level fields, so an old device can't parse v2 entries and never holds a meal. v1 pushes convert to one-item meals, and last-writer-wins keeps the losing state in history (R2) | Accepted: during the update window, an old tab's edit to a legacy one-food entry can win over a newer multi-food edit only if its corrected edit time is later. The loser stays in history and can be restored |
| M4 | Food names inside `items` reach logs or audit (A09) | No body logging is unchanged. The sentinel scan now seeds the name inside an item, and the validator's reason codes carry no values | Low |
| M5 | The legacy trigger is left in place and masks bad writes later (A04) | It only fills `items` when it is null and the old columns are set. New code never writes those columns. A follow-up task drops it in the next release | Low |

## Project Structure

### Documentation (this feature)

```text
specs/009-meal-entries/
├── plan.md              # This file
├── research.md          # Phase 0: R1–R14
├── data-model.md        # Phase 1: entry v2, MealItem, server and device migrations, derived values
├── quickstart.md        # Phase 1: test suites, manual validation V1–V7, rollout
├── contracts/
│   ├── sync-entry-v2.yaml   # Phase 1: delta to 007's sync-api.yaml (entry and version v2)
│   └── ui-meals.md          # Phase 1: card, manual list, rows, meal editor, recent meals, re-add sheet
├── checklists/
│   └── requirements.md  # From /speckit-specify
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
backend/
├── MacroCounter.Api/
│   ├── Sync/
│   │   ├── SyncContracts.cs      # LogEntryDto / EntryVersionDto v2 with MealItemDto list; v1 DTOs for conversion
│   │   ├── SyncValidator.cs      # per-type schema versions, items 1–30, item bounds, v1→v2 conversion
│   │   └── SyncStore.cs          # items as one jsonb parameter; per-item alias rewrite; pull emits v2
│   ├── Data/
│   │   ├── ActivityRecords.cs    # items property; old properties removed from the model
│   │   └── Migrations/<ts>_MealEntries.cs   # NEW: add/back-fill items, checks, nullable old columns, legacy trigger
│   └── Audit/                    # unchanged codes
└── MacroCounter.Api.Tests/
    ├── Sync/                     # v2 push/pull, conversion, alias per item, whole-meal LWW/restore
    ├── Sync/vectors/*.json       # + meal vectors and v1→v2 conversion pairs (shared with frontend)
    ├── Database/MealEntriesMigrationTests.cs   # NEW: back-fill, expand-window trigger, Down refusal
    └── Audit/SecretScan          # sentinel inside an item

frontend/
├── src/
│   ├── domain/
│   │   ├── mealEntry.ts          # NEW: defaultMealName, mealSignature, reAddMeal, manual meal state
│   │   ├── nutrition/totals.ts   # + entryTotal
│   │   ├── nutrition/trends.ts, meals.ts, quickPicks.ts   # use entryTotal / item uses
│   │   ├── review.ts             # toMealEntry, setMeal (replaces toEntries, setItemMeal)
│   │   └── types.ts              # MealItem schema
│   ├── data/
│   │   ├── records.ts            # LogEntry/EntryVersion v2 (items)
│   │   ├── db.ts                 # schema v4 migration; ENTRY_SCHEMA_VERSION = 2
│   │   ├── syncBounds.ts         # per-type versions, items bounds
│   │   ├── entryRepository.ts    # + listRecentMeals; deep "nothing changed" check
│   │   ├── repositories.ts       # NewEntry / EntryPatch with items
│   │   ├── logService.ts         # confirmMeal
│   │   └── exportData.ts         # FORMAT_VERSION = 3
│   ├── sync/syncEngine.ts        # batch by count and ~240 KiB
│   ├── features/add-food/        # ReviewEstimate (one Meal field, name), ManualEntryForm (food list), RecentMeals.tsx NEW, ReAddSheet.tsx NEW, ComposerMeal.tsx NEW (US5), useComposerMeal.ts NEW, Composer wiring
│   ├── features/today/           # EntryList rows per meal, EntryEditor → meal editor, EntryHistory shows items
│   └── features/recent/          # RecentFoods gets a Meals list
└── tests/                        # unit, component, e2e/meals.spec.ts NEW
```

**Structure Decision**: Keep the two existing projects. Meal logic goes into one new pure module
(`domain/mealEntry.ts`) next to `review.ts`. Persistence stays behind `entryRepository` / `LogService` on the
device and `SyncStore` on the server (Principle III). No new folders. New components: RecentMeals, ReAddSheet and ComposerMeal (US5).

## Complexity Tracking

| Addition | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Record schema v2 with v1-to-v2 conversion on push | Stale tabs may still push queued v1 entries right after deploy (R2) | Refusing v1: quarantines a user's offline changes for good |
| Expand/contract migration with a temporary trigger | docs/deploy.md requires each migration to work with the previous app version, because the migration runs before the deploy | Dropping columns in one step: the old code fails between migrating and deploying. Deploying first: the new code fails without `items` |
| Size-aware push batching | Meals make records up to ~12 KB, so 200 of them can exceed the 256 KiB cap (R9) | Raising the cap: weakens the 007 S5 abuse bound |
