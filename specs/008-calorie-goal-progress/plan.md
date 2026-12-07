# Implementation Plan: Calorie Goal and Progress Bar

**Branch**: `claude/calorie-goal-progress-bar-f4cfa0` | **Date**: 2026-11-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/008-calorie-goal-progress/spec.md`

## Summary

The feature adds a daily calorie goal that works like the protein goal: set from today on, kept per day, synced and exported. It also adds a calorie progress bar pinned to the top of every signed-in screen, always showing today's logged calories against today's goal, with pending and over states. And it removes the feature 005 splash intro completely.

How it's built:
- The calorie goal is a new `calorieGoal` sync record that mirrors `goal` (protein): a new server table, IndexedDB store v3, outbox key and `remoteApply` path. It reuses the protein goal's conflict rules through a generalised server upsert ([R1](./research.md#r1-a-separate-caloriegoal-record-not-a-field-on-the-protein-goal), [R2](./research.md#r2-server-mirror-the-protein-goal-tables-and-rules), [R4](./research.md#r4-device-storage-indexeddb-version-3)).
- The bar is mounted once in `App` above the view switch, `position: sticky`. It's fed by a `useTodayCalories` hook that hears about local writes through a new `source` on the existing change bus ([R5](./research.md#r5-one-pinned-bar-for-every-screen-mounted-in-app), [R6](./research.md#r6-telling-the-bar-about-local-writes)).
- Progress math moves into one generic, fully tested `goalProgress` module, with unit-typed wrappers for protein and calories ([R7](./research.md#r7-nutrition-math-one-generic-progress-function)).

## Technical Context

**Language/Version**: C# 14 / .NET 10 backend; TypeScript 6.0 (strict) + React 19 frontend (unchanged)

**Primary Dependencies**: Unchanged. ASP.NET Core Minimal APIs, Npgsql / EF Core (migration only; the sync data path is raw SQL), `idb`, `zod`, `vite-plugin-pwa`. **No new packages.**

**Storage**:
- Server: new `macro_data.calorie_goals` and `macro_data.calorie_goal_aliases` (EF Core migration `CalorieGoals`). Nothing else changes.
- Device: per-user IndexedDB moves to schema **v3** (new `calorieGoals` store only).
- `sessionStorage['macro.introPlayed']` is no longer used.
- See [data-model.md](./data-model.md).

**Testing**:
- Backend: xUnit + `WebApplicationFactory` against local PostgreSQL as the least-privilege role, extending the existing `Sync*Tests` (push, pull, merge, conflict, validator, isolation) to `calorieGoal`. Shared validation vectors gain the calorie bounds.
- Frontend: Vitest + fake-indexeddb (migration 3, repository, `remoteApply`, export, pull parser), unit tests for `goalProgress` at 100% coverage, React Testing Library for `CalorieBar`, `GoalSettings`, `App` (bar on every view), `TotalsPanel`, `DayView`.
- Playwright e2e: calorie goal journey, bar on every screen, 360 px layout, two-context sync, and no intro.

**Target Platform**: Unchanged. Modern desktop and mobile browsers (PWA).

**Project Type**: Web application (`backend/` API + `frontend/` SPA).

**Performance Goals**: The bar updates within one render of a local write (no network wait). Opening the app no longer waits up to 10 s for the intro (SC-005).

**Constraints**: Offline-capable (goal edits queue in the outbox); usable from 360 px; 44×44 px touch targets for new buttons; no colour-only states; strict CSP unchanged.

**Scale/Scope**: The owner plus a few invited friends. One new record type, one new component and hook, one reworked settings screen, and one feature removed (about 4 source files and 15 font files deleted).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design: **passes**, with no violations.*

| Principle | How this plan complies |
|---|---|
| **I. Test-First** | `tasks.md` will order a failing test before every implementation task: domain math, repository/migration, server sync, components, e2e. The intro removal starts with a failing e2e that asserts no intro appears. |
| **II. Correct Nutrition Math** | Progress is calculated in pure `domain/nutrition/goalProgress.ts` with explicit-unit wrappers (`calorieProgress` in kcal, `proteinProgress` in g). Full precision, rounded at display only. Tests cover typical, boundary (exactly met, goal 1 kcal, 6,000 vs 2,000), pending capping and invalid inputs, plus reference values. The module stays at 100% line/branch coverage. The bar's logged kcal comes from the same `sumMacros` as the totals panel (SC-003). |
| **III. Synced, Offline-Capable Data** | `calorieGoal` has a UUID, `createdAt`/`updatedAt` and a user-scoped table; server reads and writes run in the per-user transaction. Conflict rules are the documented, tested protein goal rules (corrected-time last writer wins, same-day merge with aliases; no device-clock trust). Writes go through the repository → outbox, and work offline. There's a versioned, tested migration on both sides (IndexedDB v3, EF migration). The server validates and rejects whole requests. It's included in export (v2). User removal cascades, and backup retention is as stated in 007. |
| **IV. Fast Logging** | Logging is unchanged and no slower; the app opens faster without the intro. Today's calorie total against its goal is visible on the main screen without navigating (and on every other screen). Works from 360 px, touch and mouse. |
| **V. Simplicity** | No new dependencies. The intro is removed, not flagged off. Two goal kinds share one server upsert and one progress function instead of copies. No generic "goals framework" beyond what two kinds need. |
| **VI. AI Lookup** | Not affected. Pending kcal of an unconfirmed estimate is shown but never counted as logged, so the confirmation rule still holds. |
| **VII. Security** | No new endpoints. The existing `/api/sync` auth, CSRF, `X-Sync-Account` binding, rate limits and size limits apply to the new type. A threat model is below because data exposure changes (a new activity record). Security tests are listed in [contracts/sync-api-changes.md](./contracts/sync-api-changes.md#security-tests-required-principle-vii). Logs never include goal values. The sync disclosure already covers "goals". |

### Threat model (Principle VII)

- **Assets**: each user's calorie goal history (personal health-adjacent data).
- **Trust boundaries**: browser ↔ `/api/sync` (authenticated cookie session, CSRF); API ↔ PostgreSQL (least-privilege role, per-user transaction).
- **Top threats and mitigations** (OWASP ASVS L2 / Top 10):
  1. *Broken access control (A01)*: a user reads or overwrites another user's goals by guessing ids. **Mitigation**: every statement is filtered by the session's user id inside `BeginUserTransactionAsync`; as a second guard, both new tables get row-level security with the per-user policy and no delete grant, through an updated `macro_admin.grant_app_role`; the PK includes `user_id`; isolation and migration tests are extended.
  2. *Injection / malformed input (A03)*: oversize, NaN or out-of-range `kcal`, or a forged `type`. **Mitigation**: `SyncValidator` strict schema, a whole-request reject, the DB check constraint as a second guard, and parameterised SQL only.
  3. *Cross-account leak in a shared browser*: a tab left open writes one account's goal into another's database. **Mitigation**: the existing per-user DB naming and the `X-Sync-Account` check (007 R22) cover the new store with no new code path.
  4. *Information disclosure in logs (A09)*: **Mitigation**: no logging of record contents; the existing audit codes are unchanged.
- **Out of scope**: no new external calls, no change to authentication or sessions.

## Project Structure

### Documentation (this feature)

```text
specs/008-calorie-goal-progress/
├── plan.md                       # This file
├── research.md                   # Phase 0: R1–R13
├── data-model.md                 # Phase 1: CalorieGoal, derived progress, export v2
├── quickstart.md                 # Phase 1: how to validate
├── contracts/
│   ├── sync-api-changes.md       # Delta to 007 sync-api.yaml
│   └── ui-calorie-goal.md        # Bar, Goals screen, past days, no intro
├── checklists/requirements.md
└── tasks.md                      # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
backend/
├── MacroCounter.Api/
│   ├── Data/
│   │   ├── ActivityRecords.cs           # + CalorieGoalRow, CalorieGoalAlias
│   │   ├── IdentityDbContext.cs         # + calorie_goals, calorie_goal_aliases mapping
│   │   └── Migrations/<ts>_CalorieGoals.cs
│   └── Sync/
│       ├── SyncContracts.cs             # + CalorieGoalDto
│       ├── SyncValidator.cs             # + ("calorieGoal","upsert"), MaxCalorieGoal = 20_000
│       └── SyncStore.cs                 # generalised goal upsert; pull reads calorie_goals
└── MacroCounter.Api.Tests/Sync/, Security/SyncIsolationTests.cs, Database/   # extended

frontend/
├── public/fonts/intro/                  # DELETED
├── vite.config.ts                       # drop woff2 from precache glob
├── src/
│   ├── main.tsx                         # SplashGate removed; wire calorieGoals repo, local change emit
│   ├── App.tsx                          # CalorieBar above views; "Goals" title; pending kcal state
│   ├── api/sync.ts                      # calorieGoal push/pull types; skip unknown pulled types
│   ├── app/services.tsx                 # + calorieGoals: CalorieGoalRepository
│   ├── data/
│   │   ├── records.ts                   # + CalorieGoalSchema
│   │   ├── db.ts                        # SCHEMA_VERSION 3, calorieGoals store, OutboxKey
│   │   ├── calorieGoalRepository.ts     # NEW
│   │   ├── repositories.ts, lockedData.ts, remoteApply.ts, changes.ts (source), exportData.ts (v2)
│   │   └── introSession.ts              # DELETED
│   ├── domain/
│   │   ├── goals.ts                     # goalForDay(history, day, field)
│   │   └── nutrition/goalProgress.ts    # replaces proteinProgress.ts; protein + calorie wrappers
│   ├── features/
│   │   ├── calories/CalorieBar.tsx      # NEW (+ useTodayCalories.ts)
│   │   ├── goal/GoalSettings.tsx        # protein + calorie forms
│   │   ├── shared/useDataChanges.ts     # NEW (local + remote)
│   │   ├── today/TodayScreen.tsx, TotalsPanel.tsx, useDayLog.ts, Composer (pending kcal)
│   │   └── splash/                      # DELETED
│   └── styles.css                       # bar, over stripes, sticky
└── tests/
    ├── unit/ (goalProgress, goals, calorieGoalRepository, db migration 3, remoteApply, exportData, sync parser)
    ├── components/ (CalorieBar, GoalSettings, App, TotalsPanel, DayView)
    ├── e2e/ (calorie-goal.spec.ts, no-intro.spec.ts; test.ts init script removed)
    └── DELETED: components/Splash*.test.tsx, unit/splash/*, unit/data/introSession.test.ts, e2e/splash.spec.ts, offline intro test
```

**Structure Decision**: The existing web-application layout (`backend/` + `frontend/`). New code sits beside its protein goal counterpart. The bar gets its own `features/calories/` folder because it belongs to `App`, not to Today.

## Complexity Tracking

No constitution violations to justify.
