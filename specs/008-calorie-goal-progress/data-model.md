# Data Model: Calorie Goal and Progress Bar

**Feature**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

## CalorieGoal (new, synced activity record)

A person's daily calorie target from a given day on. It's the calorie twin of `ProteinGoal` (007 data-model), and is stored and synced separately from it (research R1).

| Field | Type | Rules |
|---|---|---|
| `id` | UUID string | Stable; set on the device that first creates it. May be replaced by a canonical id on merge (R2). |
| `createdAt` | ISO timestamp | Set once. |
| `updatedAt` | ISO timestamp | Bumped on every change, always later than the previous value (`laterThan`). |
| `schemaVersion` | integer | `RECORD_SCHEMA_VERSION` (1). |
| `effectiveFrom` | day key `YYYY-MM-DD` | Natural key: at most one live record per person per day. |
| `kcal` | number \| null | Kilocalories. `null` clears the goal from `effectiveFrom` on. Otherwise `0 < kcal ≤ 20000`, finite, stored at full precision. |

**Goal on a day**: the record with the largest `effectiveFrom` ≤ that day. Its `kcal`, or "no goal" when there is no such record or its `kcal` is `null` (`goalForDay(history, day, 'kcal')`).

**Changes**: setting a goal writes the record for *today* (creating it, or replacing today's value if one exists). Earlier records are never edited from the UI, so past days keep their goal (FR-003).

**Conflicts** (same as `ProteinGoal`, 007):
- Same record edited on two devices: the later server-corrected `updatedAt` wins. The other push is reported `superseded`.
- Two devices each create a record for the same `effectiveFrom`: the server keeps the first as canonical and records the second id in `calorie_goal_aliases`. The push is reported `merged` with `canonicalId`, and the device re-keys its local record.
- There is no delete operation. Clearing is an upsert with `kcal: null`.

### Server storage: `macro_data.calorie_goals`

| Column | Type | Notes |
|---|---|---|
| `user_id` | uuid | PK part; FK → users, `on delete cascade`. |
| `id` | uuid | PK part. |
| `created_at` | timestamptz | |
| `effective_at` | timestamptz | Server-corrected `updatedAt`; drives last-writer-wins. |
| `schema_version` | int | |
| `revision` | bigint | Per-user sync revision; index `(user_id, revision)`. |
| `deleted_at` | timestamptz null | Kept for parity with the other tables; unused. |
| `effective_from` | date | Unique index `(user_id, effective_from)`. |
| `kcal` | double precision null | Check: `kcal is null or (kcal > 0 and kcal <= 20000)`. |

`macro_data.calorie_goal_aliases (user_id, alias_id, canonical_id)`, PK `(user_id, alias_id)`, FK cascade. Same as `protein_goal_aliases`.

Row-level scoping is the same as the other `macro_data` tables. Every statement runs inside the per-user transaction (`BeginUserTransactionAsync`). Both tables also have row-level security enabled, with the app role's policy `user_id = current_setting('macro.user_id')` and no delete grant, added by redefining `macro_admin.grant_app_role` to include them (as in the `ActivityData` migration).

### Device storage: IndexedDB `calorieGoals` store (database version 3)

- Key path `id`; unique index `effectiveFrom`.
- Migration 3 only creates the store. Existing stores and records are untouched.
- Outbox key: `calorieGoal:${id}`. Change type for listeners: `'calorieGoal'`.

## Daily calorie progress (derived, never stored)

Calculated by pure functions in `domain/nutrition/goalProgress.ts` (research R7), rounded only for display.

| Value | Definition |
|---|---|
| `loggedKcal` | Sum of `macros.kcal` over today's entries (missing values count as 0, as in `sumMacros`). |
| `goalKcal` | Goal on today, or none, in which case there's no progress and no bar. |
| `remainingKcal` | `max(goal − logged, 0)` |
| `exceededKcal` | `max(logged − goal, 0)` |
| `met` / over | `logged ≥ goal` (met); the bar shows the *over* state when `exceededKcal > 0`. |
| `loggedPct` | `min(logged / goal, 1) × 100` |
| `pendingPct` | `min((logged + pending) / goal, 1) × 100 − loggedPct`, where `pending` is the kcal of an open, unconfirmed estimate. |

Invariants (tested):
- `loggedPct + pendingPct ≤ 100`, and both are ≥ 0.
- `remaining − exceeded = goal − logged`.
- `loggedKcal` equals the Calories figure in the totals panel for the same day (SC-003).
- Negative or non-finite inputs throw. Goal ≤ 0 throws.

## Export file (format version 2)

`{ format: 'macro-counter-export', formatVersion: 2, exportedAt, entries, savedFoods, proteinGoals, calorieGoals, entryVersions }`. `calorieGoals` holds the full history as stored (research R11).

## Removed

- `sessionStorage['macro.introPlayed']` is no longer read or written. Any value left from an older version is ignored.
