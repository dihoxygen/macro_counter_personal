# Research: Weight Tracker

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-12-14

The stack, storage and sync are set by features 001–010, so the Technical Context had no open unknowns. These are the design decisions the feature needs, each checked against the code as of `c361c33`.

## R1. A new `weighIn` sync record

- **Decision**: Weigh-ins are a new record type, `weighIn`, with these fields:
  - the usual meta: `id`, `createdAt`, `updatedAt`, `schemaVersion`;
  - `dayKey`: the local day the reading belongs to;
  - `weighedAt`: the device time when it was taken;
  - `weight: { amount, unit }`, where `unit` is `'kg' | 'lb'`.

  It is stored in its own local store and server table, and it supports `upsert` and `delete`.
- **Rationale**: A weigh-in is activity data, so Principle III applies, and it is independent of every existing record type. It needs both behaviours that exist today, in two different records:
  - a natural key (one per day), like goals;
  - deletion, like entries.

  A separate type keeps both rules in one small, tested path, without touching the entry or goal paths.
- **Alternatives considered**:
  - *Reuse the goal tables with a kind column*: goals have no delete, and their key is `effective_from`. Bending them would risk two shipped features. Rejected.
  - *Store weigh-ins as log entries*: entries are meals, with items and versions. Rejected.

## R2. Store the weight as entered, with its unit

- **Decision**: `weight` keeps exactly what the person typed: amount and unit (`{ amount: 177.3, unit: 'lb' }`). Nothing is converted or rounded when stored. Pure functions in `domain/weight/` handle the rest:
  - conversion: `toKg` and `fromKg`, using the exact factor 1 lb = 0.45359237 kg;
  - averages and changes, computed in kg at full precision;
  - display: the result is converted to the display unit and rounded to one decimal only when shown.
- **Rationale**:
  - Principle II: quantities carry explicit units, and rounding happens only at display time.
  - The spec's edge case: switching lb → kg → lb must show the typed number again. Keeping the typed value avoids round-trip drift (177.3 lb → 80.42… kg → 177.3 lb).
- **Alternatives considered**: Storing kg only. Every lb entry would then be stored converted, and redisplaying it would depend on float round-trips. It also loses what the person actually typed. Rejected.

## R3. One weigh-in per day, and the conflict rules

- **Decision**: The server enforces one live weigh-in per person per day with a partial unique index on `(user_id, day_key) where deleted_at is null`. The rules, all judged on the server-corrected `updatedAt` (007 `ClockSkew`), never on raw device clocks:
  1. **Same record changed on two devices**: last writer wins. The loser is reported `superseded`, and the winner gets a new revision so it goes out again (as for goals).
  2. **A different live weigh-in already holds the pushed record's day**: this happens when two devices log the same day offline, or when one device moves a weigh-in onto a day another device has just logged. The record already on that day is canonical:
     - the pushed id is recorded in `weigh_in_aliases`;
     - if the pushed id had its own row, that row becomes a tombstone;
     - the canonical row takes the pushed weight and time only if the push is later;
     - the push is reported `merged` with `canonicalId`, and the device re-keys its copy.

     This is the same alias machinery (`MergeTargetAsync`) that foods and goals use.
  3. **Delete**: the row becomes a tombstone (`deleted_at`, weight and times cleared) if the delete is later than the stored state. Otherwise it is reported `superseded`. An upsert for a tombstoned id never brings it back: there is no restore for weigh-ins.
  4. **Ids reach the canonical row**: a delete or upsert of an alias id applies to its canonical row under the same rules.
- **Rationale**: Principle III requires rules that are deterministic, documented, tested, and independent of device clocks. Rules 1, 2 and 4 reuse code paths already proven by goals and foods, and rule 3 mirrors entry deletion. The device also refuses to move a weigh-in onto an occupied day (FR-016), so rule 2 only comes into play when two devices race while offline.
- **Alternatives considered**:
  - *Keep both weigh-ins of a raced day*: this breaks FR-003, and the chart would show two dots for one day. Rejected.
  - *Reject the second one*: a rejected change blocks the outbox. The 007 rule rejects a whole invalid request, so sync would fail for good. Rejected.

## R4. The unit choice: a small synced `settings` record

- **Decision**: Add a second record type, `settings`, with one field: `weightUnit: 'kg' | 'lb'`. The server keeps at most one row per person (`macro_data.user_settings`, primary key `user_id`):
  - A push of any `settings` id is applied to that row by last writer wins on the corrected `updatedAt`.
  - When the device's id differs from the stored row's id, the push is reported `merged` with the stored id, and the device re-keys its copy. No alias table is needed, because the natural key is the person.
  - With no record, the device shows lb (FR-006).
- **Rationale**: The spec says the unit follows the account. The constitution allows only device-only preferences (such as the camera id) to stay unsynced, and this one is meant to sync. A single settings record is the smallest synced shape. Later account-wide preferences can become fields on it, but this feature adds only `weightUnit` (Principle V).
- **Alternatives considered**:
  - *Device-only, in the `meta` store like the camera id*: it fails FR-006 on a second device. Rejected.
  - *Infer the unit from the latest weigh-in*: switching the toggle without logging would not stick, and the rule would surprise people. Rejected.
  - *An `/api/account/settings` endpoint*: it would not work offline, and it would need a second write path besides sync. Rejected.

## R5. Validation bounds

- **Decision**: The allowed amount depends on the unit, `lb` from 20 to 700 and `kg` from 9.0718474 to 317.514659, so both sides of the range are the same weight. The input enforces at most one decimal place and accepts `.` or `,` as the separator. The day cannot be in the future on the device. The server checks:
  - the amount is a finite JSON number, within the bounds of its unit;
  - `unit ∈ {kg, lb}`;
  - `dayKey` is a valid date, no later than the server's UTC date plus one day (that day of margin covers time zones ahead of UTC);
  - `settings.weightUnit ∈ {kg, lb}`.

  A database check constraint mirrors the bounds. Any failure rejects the whole request (007). New cases in the shared `backend/MacroCounter.Api.Tests/Sync/vectors/bounds.json` keep the device and server checks in step, beside the existing goal bounds.
- **Rationale**: These are the spec's bounds, applied once in each place. The server does not enforce decimal places: float representation makes that unreliable, and it would add nothing, because only the input can produce extra digits.

## R6. Averages, change and chart: pure functions in `domain/weight/`

- **Decision**: `domain/weight/trend.ts` exports pure functions with explicit units:
  - `sevenDayAverageKg(weighIns, dayKey)`: the mean of the weigh-ins in the 7 local days ending on `dayKey`, or `null` when there are none.
  - `weightTrend(weighIns, today, rangeDays)`, which returns:
    - `latest`: the most recent weigh-in overall;
    - `averageKg`: the 7-day average at the latest weigh-in, or `null` with fewer than 3 weigh-ins in total;
    - `changeKg`: the average at the last weigh-in in the range minus the average at the first, or `null` with fewer than 2 in range;
    - `dots`: one per weigh-in in the range;
    - `lineSegments`: the 7-day average at each weigh-in day, split wherever consecutive weigh-ins are more than 7 days apart, and empty with fewer than 3 weigh-ins in total;
    - `summary`: the facts for the chart's text alternative.

  The module has the same 100% line and branch coverage gate as `domain/nutrition/`.
- **Rationale**: Principle II governs nutrition math. Weight sits beside it, the numbers drive what people see about their health, and the spec's SC-002 asks for reference values. So the same discipline applies. Keeping drawing out of this module means it can be tested with no DOM.

## R7. Chart: inline SVG, the `TrendChart` approach

- **Decision**: A new `features/trends/WeightChart.tsx` draws `weightTrend`'s output as inline SVG:
  - hollow dots for weigh-ins and a thicker accent polyline for the 7-day average, per the design;
  - a small y-axis with 2–3 round gridlines in the display unit;
  - `role="img"` with an `aria-label` from `summary`;
  - a legend that tells dots from the line by shape (dot versus line), not by colour alone (FR-011).

  No chart library is added.
- **Rationale**: This follows `TrendChart` and research R19 of 001 (no chart library), and Principle V.

## R8. Trends screen layout and the Weigh-ins view

- **Decision**:
  - `TrendsView` keeps the range buttons at the top and renders `WeightCard` (new, in `features/weight/`) above a `<section>` titled "Food" that holds the existing averages, charts and table, unchanged.
  - `App`'s `View` gains `'weighIns'`, titled "Weigh-ins". It is reached from the card's link, and Back goes to Trends. A `UNDER_TRENDS` list keeps the Trends tab lit (the same idea as `UNDER_MORE`).
  - Tapping a row in `WeighInList` opens an inline editor in place, with the existing `Expand` animation (010). The editor has weight, unit-aware input, day, time, Save, Delete and Cancel.
- **Rationale**: This matches the agreed design and reuses the open-in-place pattern people already know from entries. The new pieces are all in one feature folder.

## R9. Logging today's weight

- **Decision**: `WeightCard`'s field shows today's weigh-in if there is one; otherwise it is empty. Save calls `weighIns.saveForDay(today, amount, unit)`. The repository updates today's live record or creates one (FR-003). Today comes from `useCurrentDayKey`, so the field clears at midnight. The unit toggle writes `settings` immediately. Save is disabled while the field is empty or invalid, and an invalid value shows the range message next to the field.
- **Rationale**: This takes at most two interactions after typing the number (FR-002). It reuses the midnight handling that the header bars already rely on.

## R10. Device storage: IndexedDB version 5

- **Decision**: Raise `SCHEMA_VERSION` from 4 to 5. Migration 5 creates two stores:
  - `weighIns`, key `id`, with a non-unique index on `dayKey`. Tombstones are removed locally, so live rows are unique per day by repository rule.
  - `settings`, key `id`.

  Wiring to add:
  - `weighIn:${id}` and `settings:${id}` in `OutboxKey`, with delete in the weigh-in outbox op;
  - `'weighIn' | 'settings'` in `ChangedType`;
  - `IdbWeighInRepository` and `IdbSettingsRepository`;
  - `remoteApply` handling for upsert, delete, and merge to the canonical id;
  - the push builder, `lockedData`, and the pull parser, whose deletion type enum gains `weighIn`.
- **Rationale**: This is an additive migration, so existing data is untouched. It follows the 008 R4 pattern.

## R11. Older app versions

- **Decision**: No special handling. Since 008 R3 the device skips pulled record types it does not know, so a pre-011 tab ignores `weighIn` and `settings` until it auto-updates. Its cursor still advances. After updating, a full re-pull is not needed for weigh-ins, because a pre-011 device never had any. Migration 5 resets the stored pull cursor to 0 so the updated device receives the weigh-ins and settings it skipped. The re-pull is idempotent for the other types.
- **Rationale**: Without the cursor reset, a device that was open during the rollout would never receive weigh-ins logged elsewhere in that window. One re-pull is cheap at this scale.

## R12. Export, user removal, backups

- **Decision**: The export gains `weighIns` (live only) and `settings`, and `FORMAT_VERSION` goes from 3 to 4. Both new tables cascade-delete with the user, and backups follow 007's stated retention. Tombstones keep only the id and times, because the weight is cleared on delete.
- **Rationale**: These are FR-018 and Principle III's export and removal rules.
