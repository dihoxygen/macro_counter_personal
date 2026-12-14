# Data Model: Weight Tracker

**Feature**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

## WeighIn (new, synced activity record)

One body-weight reading belonging to one person (research R1, R2).

| Field | Type | Rules |
|---|---|---|
| `id` | UUID string | Stable; set on the device that creates it. May be replaced by a canonical id on merge (R3). |
| `createdAt` | ISO timestamp | Set once. |
| `updatedAt` | ISO timestamp | Bumped on every change, always later than the previous value (`laterThan`). |
| `schemaVersion` | integer | `RECORD_SCHEMA_VERSION` (1). |
| `dayKey` | day key `YYYY-MM-DD` | The local day the reading belongs to. Natural key: at most one live weigh-in per person per day. Never in the future on the device. |
| `weighedAt` | ISO timestamp | When it was taken: the save time, or the time the person set when editing. Shown as the row's time. |
| `weight.amount` | number | As typed, full precision. `lb`: 20 ≤ amount ≤ 700. `kg`: 9.0718474 ≤ amount ≤ 317.514659 (R5). Finite. |
| `weight.unit` | `'kg' \| 'lb'` | The unit it was typed in. Never converted when stored. |

**Changes and state**:

- **Live → live (edit)**: the weight, `dayKey` or `weighedAt` change. Moving to a day with another live weigh-in is refused on the device (FR-016).
- **Live → deleted**: the record is removed from the device's store and queued as `delete`. On the server it becomes a tombstone: `deleted_at` set, and `day_key`, `weighed_at`, `amount` and `unit` cleared.
- **Deleted → live**: never. A later upsert of a tombstoned id is `superseded` (R3 rule 3).
- **Saving today's weight**: the device updates today's live record if one exists, else creates one (FR-003).

**Conflicts**: last writer wins on the server-corrected `updatedAt`. When two live records land on the same day, the one already on that day is canonical and the other is merged into it through `weigh_in_aliases` (R3).

### Server storage: `macro_data.weigh_ins`

| Column | Type | Notes |
|---|---|---|
| `user_id` | uuid | PK part; FK → users, `on delete cascade`. |
| `id` | uuid | PK part. |
| `created_at` | timestamptz | |
| `effective_at` | timestamptz | Server-corrected `updatedAt` (or delete time); drives last writer wins. |
| `schema_version` | int | |
| `revision` | bigint | Per-user sync revision; index `(user_id, revision)`. |
| `deleted_at` | timestamptz null | Tombstone marker. |
| `day_key` | date null | Partial unique index `(user_id, day_key) where deleted_at is null`. |
| `weighed_at` | timestamptz null | |
| `amount` | double precision null | |
| `unit` | text null | Check: `(deleted_at is not null and amount is null and unit is null) or (unit = 'lb' and amount between 20 and 700) or (unit = 'kg' and amount between 9.0718474 and 317.514659)`. |

`macro_data.weigh_in_aliases (user_id, alias_id, canonical_id)`, PK `(user_id, alias_id)`, FK cascade. It has the same shape as `protein_goal_aliases`.

## Settings (new, synced activity record)

The person's account-wide display preferences. This feature adds only the weight unit (research R4).

| Field | Type | Rules |
|---|---|---|
| `id`, `createdAt`, `updatedAt`, `schemaVersion` | meta | As above. |
| `weightUnit` | `'kg' \| 'lb'` | No record means `'lb'` (FR-006). |

At most one per person. Any device's id is merged onto the stored row (`merged` + `canonicalId`). Last writer wins. There is no delete.

### Server storage: `macro_data.user_settings`

| Column | Type | Notes |
|---|---|---|
| `user_id` | uuid | **PK**; FK → users, cascade. |
| `id` | uuid | The canonical record id. |
| `created_at`, `effective_at`, `schema_version`, `revision` | | As for other tables; index `(user_id, revision)`. |
| `weight_unit` | text | Check `weight_unit in ('kg','lb')`. |

**Both tables**: every statement runs inside the per-user transaction. Row-level security is enabled with the app role's `user_id = current_setting('macro.user_id')` policy and no delete grant, added by redefining `macro_admin.grant_app_role` (as in `CalorieGoals`). `weigh_in_aliases` gets the same treatment.

## Device storage: IndexedDB version 5

| Store | Key | Indexes | Notes |
|---|---|---|---|
| `weighIns` | `id` | `dayKey` (non-unique) | Live weigh-ins only. A pulled deletion removes the record. |
| `settings` | `id` | none | Zero or one record. |

- Migration 5 creates both stores and resets `meta['sync.cursor']` to 0 (research R11). Existing stores are untouched.
- Outbox keys: `weighIn:${id}` (op `upsert` or `delete`) and `settings:${id}`. Change types: `'weighIn'`, `'settings'`.

## Weight trend (derived, never stored)

These are computed by pure functions in `domain/weight/` (research R6) in kg at full precision. They are converted and rounded to one decimal only for display.

| Value | Definition |
|---|---|
| `kg(w)` | `w.amount` if `kg`, else `w.amount × 0.45359237`. |
| `avg7(d)` | Mean of `kg(w)` over live weigh-ins with `d − 6 ≤ dayKey ≤ d`. `null` when there are none. |
| `latest` | The weigh-in with the greatest `dayKey`, regardless of range. |
| `average` | `avg7(latest.dayKey)`, shown only when there are at least 3 weigh-ins in total. Otherwise "–". |
| `inRange` | Weigh-ins with `today − (rangeDays − 1) ≤ dayKey ≤ today`. |
| `change` | `avg7(last of inRange) − avg7(first of inRange)` when `inRange` has at least 2. Otherwise "–". |
| `dots` | One `(dayKey, kg)` per weigh-in in `inRange`. |
| `line` | `(dayKey, avg7(dayKey))` for each weigh-in in `inRange`, split into segments wherever two consecutive weigh-ins are more than 7 days apart. Empty with fewer than 3 weigh-ins in total. |
| `delta(w)` | For the Weigh-ins list: `kg(w) − kg(previous weigh-in by dayKey)`. None for the oldest. |

Invariants (tested):
- `display(fromKg(toKg(x, u), u))` = `x` to one decimal, for every in-range value typed with one decimal.
- `avg7` of a single weigh-in equals that weigh-in.
- Days without a weigh-in never contribute 0.
- The change is antisymmetric under reversing the order (sanity check on the reference set).
- Reference values: a fixed 30-day set (in `tests/unit/weight/fixtures.ts`) with hand-computed averages and change, in both units.
- Invalid inputs throw: a non-finite amount, an unknown unit, or a malformed day key.

## Export file (format version 4)

`{ format: 'macro-counter-export', formatVersion: 4, exportedAt, entries, savedFoods, proteinGoals, calorieGoals, entryVersions, weighIns, settings }`. `weighIns` holds live weigh-ins as stored, with the unit they were typed in. `settings` is the record or `null`.
