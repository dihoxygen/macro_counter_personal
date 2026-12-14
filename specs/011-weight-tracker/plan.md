# Implementation Plan: Weight Tracker

**Branch**: `claude/weight-tracker-feature-52b9b8` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/011-weight-tracker/spec.md`

## Summary

People log their body weight from a Weight card at the top of the Trends tab. They see Latest, a 7-day average and the change over the shared 7/30/90-day range, plus a chart of weigh-ins with a 7-day average line. A Weigh-ins screen lets them correct or delete readings. Pounds are the default, and the kg/lb choice follows the account.

How it's built:
- **Weigh-ins** are a new `weighIn` sync record. It's stored as typed (amount + unit), allows one live weigh-in per day, and supports delete. On the server, merges onto an occupied day reuse the alias machinery that foods and goals already use, and deletes reuse the tombstone approach from entries ([R1](./research.md#r1-a-new-weighin-sync-record), [R2](./research.md#r2-store-the-weight-as-entered-with-its-unit), [R3](./research.md#r3-one-weigh-in-per-day-and-the-conflict-rules)).
- **The unit** lives in a new single-row `settings` sync record ([R4](./research.md#r4-the-unit-choice-a-small-synced-settings-record)).
- **The trend math** lives in pure, fully covered `domain/weight/` functions ([R6](./research.md#r6-averages-change-and-chart-pure-functions-in-domainweight)). The chart is inline SVG, like `TrendChart` ([R7](./research.md#r7-chart-inline-svg-the-trendchart-approach)).
- **The UI**: `TrendsView` gains `WeightCard` above a "Food" section, and `App` gains a `weighIns` view ([R8](./research.md#r8-trends-screen-layout-and-the-weigh-ins-view)).

## Technical Context

**Language/Version**: C# 14 / .NET 10 backend; TypeScript 6.0 (strict) + React 19 frontend (unchanged)

**Primary Dependencies**: Unchanged. ASP.NET Core Minimal APIs, Npgsql / EF Core (migration only; sync data path is raw SQL), `idb`, `zod`, `vite-plugin-pwa`. **No new packages.**

**Storage**:
- Server: new `macro_data.weigh_ins`, `macro_data.weigh_in_aliases` and `macro_data.user_settings` (EF Core migration `WeighIns`), with row-level security through a redefined `macro_admin.grant_app_role`.
- Device: per-user IndexedDB moves to schema **v5** (new `weighIns` and `settings` stores; pull cursor reset).
- See [data-model.md](./data-model.md).

**Testing**:
- Backend: xUnit + `WebApplicationFactory` against local PostgreSQL as the least-privilege role. The existing `Sync*Tests` (push, pull, conflict, validator), `SyncIsolationTests` and database/RLS tests are extended to `weighIn` and `settings`. The shared `Sync/vectors/bounds.json` gains the weight bounds, used by both sides.
- Frontend: Vitest + fake-indexeddb for migration 5, both repositories, `remoteApply` (upsert, delete, merge re-key), export v4 and the pull parser. Unit tests for `domain/weight/` against reference values, with `src/domain/**` already gated at 100%. React Testing Library for `WeightCard`, `WeightChart`, `WeighInList`, `TrendsView` and `App` navigation.
- Playwright e2e: `weight.spec.ts`, covering the journey, unit persistence, edit/delete, 360 px layout, touch targets, offline log, and two-context sync.

**Target Platform**: Unchanged: modern desktop and mobile browsers (PWA).

**Project Type**: Web application (`backend/` API + `frontend/` SPA).

**Performance Goals**: The card updates within one render of a local save, with no network wait. Trend math over the 90-day range (at most 90 weigh-ins) is trivially fast, so nothing is cached.

**Constraints**: Offline-capable (writes queue in the outbox). Usable from 360 px. 44×44 px touch targets. No colour-only meaning. The strict CSP is unchanged.

**Scale/Scope**: The owner plus a few invited friends. This adds two record types, one view, about four new components, one domain module and one migration on each side.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design: **passes**, with no violations.*

| Principle | How this plan complies |
|---|---|
| **I. Test-First** | `tasks.md` will put a failing test before each implementation task: domain math, migration and repositories, the server validator, store and isolation, components, then e2e. |
| **II. Correct Nutrition Math** | Weight math follows the same rules. It lives in pure functions in `domain/weight/`. Every weight carries an explicit unit (`{amount, unit}`), and conversion uses the exact factor. Values are stored as typed and rounded only at display. Tests cover reference values, boundaries (20/700 lb and their kg equivalents, a single weigh-in, gaps over 7 days) and invalid inputs. The existing `src/domain/**` gate keeps 100% line and branch coverage. |
| **III. Synced, Offline-Capable Data** | Both records have UUIDs, `createdAt`/`updatedAt`, user-scoped tables, and server access inside the per-user transaction. The conflict rules (R3, R4) are deterministic, use the server-corrected time and are tested: concurrent edit, edit versus delete, same-day race, alias delete, long offline. Deletions are tombstones and never resurrect. Writes go through the repositories to the outbox and work offline, and the sync status shows unsynced changes. Both sides have a versioned, tested migration (IndexedDB v5, EF `WeighIns`). The server validates and rejects whole requests. Both are in the export (v4). User removal cascades, and backups follow 007's retention. |
| **IV. Fast Logging** | Food logging is untouched, and today's totals stay in the header on every screen. Logging a weight is type plus Save on the Trends tab, within 3 interactions (SC-001). Works from 360 px with touch and mouse. |
| **V. Simplicity** | No new dependencies. The chart is hand-drawn SVG, like `TrendChart`. The settings record holds only `weightUnit`. Server rules reuse `MergeTargetAsync`, `BumpAsync` and the tombstone approach instead of a new framework. |
| **VI. AI Lookup** | Not affected. Weigh-ins are never sent to Claude. |
| **VII. Security** | No new endpoints. The existing `/api/sync` auth, CSRF, `X-Sync-Account` binding, rate limits and size limits apply to the new types. Data exposure changes (new health data), so there is a threat model below. The required tests are in [contracts/sync-api-changes.md](./contracts/sync-api-changes.md#security-tests-required-principle-vii). Logs never include weights. The sync disclosure is updated to name weigh-ins (below). |

### Threat model (Principle VII)

- **Assets**: each user's body-weight history and unit preference. Weight history is personal health data, more sensitive than food goals.
- **Trust boundaries**: browser ↔ `/api/sync` (authenticated cookie session, CSRF); API ↔ PostgreSQL (least-privilege role, per-user transaction, RLS).
- **Top threats and mitigations** (OWASP ASVS L2 / Top 10):
  1. **Broken access control (A01)**: a user reads, overwrites, deletes or merges into another user's weigh-ins by guessing ids or days. *Mitigation*:
     - every statement is filtered by the session's user id inside `BeginUserTransactionAsync`;
     - primary keys and the alias lookup include `user_id`;
     - RLS with the per-user policy and no delete grant is on all three new tables;
     - isolation and RLS tests are extended.
  2. **Injection or malformed input (A03)**: NaN, out-of-range, string-typed or unknown-unit weights; future days; forged types or ops. *Mitigation*: the strict `SyncValidator` with whole-request reject, strict JSON number handling, DB check constraints as a second guard, and parameterised SQL only.
  3. **Cross-account leak in a shared browser**: covered by the per-user IndexedDB naming and the `X-Sync-Account` check (007 R22), with no new code path.
  4. **Information disclosure (A09)**: no logging of record contents; deleted weigh-ins keep no weight on the server. Export is only for the signed-in user.
- **Disclosure**: the pre-sync notice and the Account screen's data description name "weigh-ins" among the synced data (Principle VII, Accountability).
- **Out of scope**: no new external calls, and no change to authentication or sessions.

## Project Structure

### Documentation (this feature)

```text
specs/011-weight-tracker/
├── plan.md                      # This file
├── research.md                  # Phase 0: R1–R12
├── data-model.md                # Phase 1: WeighIn, Settings, derived trend, export v4
├── quickstart.md                # Phase 1: how to validate
├── contracts/
│   ├── sync-api-changes.md      # Delta to the 007/008 sync contract
│   └── ui-weight.md             # Trends Weight card, Weigh-ins screen
├── checklists/requirements.md
└── tasks.md                     # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
backend/
├── MacroCounter.Api/
│   ├── Data/
│   │   ├── ActivityRecords.cs           # + WeighInRow, WeighInAlias, UserSettingsRow
│   │   ├── IdentityDbContext.cs         # + weigh_ins, weigh_in_aliases, user_settings mapping
│   │   └── Migrations/<ts>_WeighIns.cs  # tables, partial unique index, checks, RLS, grant_app_role
│   └── Sync/
│       ├── SyncContracts.cs             # + WeightDto, WeighInDto, SettingsDto
│       ├── SyncValidator.cs             # + ("weighIn","upsert"|"delete"), ("settings","upsert"), bounds
│       └── SyncStore.cs                 # UpsertWeighInAsync, DeleteWeighInAsync, UpsertSettingsAsync; pull reads both
└── MacroCounter.Api.Tests/Sync/ (+ vectors/bounds.json), Security/SyncIsolationTests.cs, Database/   # extended

frontend/
├── src/
│   ├── App.tsx                          # 'weighIns' view, UNDER_TRENDS, title
│   ├── main.tsx, app/services.tsx       # + weighIns, settings repositories
│   ├── api/sync.ts                      # weighIn/settings push + pull types; weighIn deletions
│   ├── data/
│   │   ├── records.ts                   # + WeighInSchema, SettingsSchema, bounds
│   │   ├── db.ts, migrations.ts         # SCHEMA_VERSION 5, stores, OutboxKey, cursor reset
│   │   ├── weighInRepository.ts         # NEW: saveForDay, update, delete, listAll
│   │   ├── settingsRepository.ts        # NEW: getWeightUnit, setWeightUnit
│   │   ├── repositories.ts, userRepositories.ts, remoteApply.ts, changes.ts, lockedData.ts, exportData.ts (v4)
│   ├── domain/weight/
│   │   ├── units.ts                     # NEW: toKg, fromKg, bounds, parseWeightInput, formatWeight
│   │   └── trend.ts                     # NEW: sevenDayAverageKg, weightTrend, deltas
│   ├── features/
│   │   ├── trends/TrendsView.tsx        # Weight card first, Food section
│   │   ├── trends/WeightChart.tsx       # NEW
│   │   └── weight/                      # NEW: WeightCard.tsx, WeighInList.tsx, WeighInEditor.tsx, useWeighIns.ts, useWeightUnit.ts
│   ├── features/sync/SyncNotice.tsx     # disclosure names weigh-ins
│   └── styles.css                       # weight card, chart, unit toggle
└── tests/
    ├── unit/ (weight/units, weight/trend, weighInRepository, settingsRepository, db migration 5, remoteApply, exportData, sync parser)
    ├── components/ (WeightCard, WeightChart, WeighInList, TrendsView, App)
    └── e2e/weight.spec.ts
```

**Structure Decision**: The existing web-application layout (`backend/` + `frontend/`). Weight UI gets its own `features/weight/` folder, except the chart, which sits with the other trend charts. Server code goes beside the goal and entry paths it reuses.

## Complexity Tracking

No constitution violations to justify.
