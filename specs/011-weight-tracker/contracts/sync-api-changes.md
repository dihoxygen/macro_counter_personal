# Contract Change: Sync API (`/api/sync`)

**Base contract**: [007 sync-api.yaml](../../007-cross-device-sync/contracts/sync-api.yaml), as amended by [008](../../008-calorie-goal-progress/contracts/sync-api-changes.md) | **Research**: [R1–R5, R11](../research.md)

Feature 011 adds two record types. Nothing else about the endpoints, authentication, the `X-Sync-Account` header, paging or errors changes.

## Record type enum

- `RecordType`: `[entry, food, goal, calorieGoal, version, weighIn, settings]`
- Push ops:
  - `weighIn`: `upsert` or `delete`. A delete must carry `deletedAt`, as an entry delete does.
  - `settings`: `upsert` only. A `delete` rejects the whole request (400).
- Pulled deletion `type`: `weighIn` is added (`{ type: 'weighIn', revision, id, deleted: true }`).

## New schemas

```yaml
Weight:
  type: object
  required: [amount, unit]
  properties:
    unit: { type: string, enum: [kg, lb] }
    amount: { type: number }   # lb: 20–700; kg: 9.0718474–317.514659 (inclusive)

WeighIn:
  allOf:
    - $ref: "#/components/schemas/Meta"
    - type: object
      required: [dayKey, weighedAt, weight]
      properties:
        dayKey: { type: string, format: date }      # ≤ server UTC date + 1 day
        weighedAt: { type: string, format: date-time }
        weight: { $ref: "#/components/schemas/Weight" }

Settings:
  allOf:
    - $ref: "#/components/schemas/Meta"
    - type: object
      required: [weightUnit]
      properties:
        weightUnit: { type: string, enum: [kg, lb] }
```

## Push

```json
{
  "clientNow": "2026-12-14T07:12:30Z",
  "changes": [
    { "type": "weighIn", "op": "upsert", "id": "…", "record": { "id": "…", "createdAt": "…", "updatedAt": "…", "schemaVersion": 1,
      "dayKey": "2026-12-14", "weighedAt": "2026-12-14T07:12:00Z", "weight": { "amount": 177.3, "unit": "lb" } } },
    { "type": "weighIn", "op": "delete", "id": "…", "deletedAt": "2026-12-14T07:15:00Z" },
    { "type": "settings", "op": "upsert", "id": "…", "record": { "id": "…", "createdAt": "…", "updatedAt": "…", "schemaVersion": 1,
      "weightUnit": "lb" } }
  ]
}
```

These results use the existing statuses, following the rules of research R3 and R4:

| Situation | Status |
|---|---|
| Stored, or tombstoned by a later delete | `applied` |
| A later state of the same record is already stored, or the id is a tombstone | `superseded` |
| Another live weigh-in holds that day, or the id is a known alias | `merged` + `canonicalId` (the device re-keys) |
| `settings` from an id other than the stored row's | `merged` + `canonicalId` (the stored row's id) |

Validation rejects the whole request if any of these fail:
- `record.id == id`;
- a known `schemaVersion`;
- a valid `dayKey`, no later than the server's UTC date + 1;
- a valid `weighedAt`;
- `unit ∈ {kg, lb}`;
- `amount` a finite JSON number within its unit's bounds (strict number handling, as in 008);
- `weightUnit ∈ {kg, lb}`;
- `deletedAt` present on a delete.

## Pull

`GET /api/sync/changes?since=N` may now also return:

```json
{ "type": "weighIn", "revision": 51, "record": { "id": "…", "dayKey": "2026-12-14", "weighedAt": "…",
  "weight": { "amount": 177.3, "unit": "lb" }, "createdAt": "…", "updatedAt": "…", "schemaVersion": 1 } }
{ "type": "weighIn", "revision": 52, "id": "…", "deleted": true }
{ "type": "settings", "revision": 53, "record": { "id": "…", "weightUnit": "kg", "createdAt": "…", "updatedAt": "…", "schemaVersion": 1 } }
```

The repeatable-read snapshot covers the new tables, so the cursor never skips one. Pre-011 devices skip both types (008 R3). Migration 5 resets the cursor once those devices update (R11).

## Security tests required (Principle VII)

- An unauthenticated push or pull containing `weighIn` or `settings` → 401.
- An `X-Sync-Account` naming another user → refused, as for other types.
- User A's weigh-ins and settings never appear in user B's pull. B can't overwrite or delete A's weigh-in by reusing its id, and can't merge into A's day (extend `SyncIsolationTests`).
- Out-of-range or malformed values → 400, and nothing from that request is stored: `amount` 19.9 lb, 700.1 lb, 9 kg, NaN or `"177"`; unit `st`; a `dayKey` two days ahead; a `settings` delete; a `weighIn` delete without `deletedAt`.
- Row-level security: with the app role, a statement for another `macro.user_id` sees no rows in `weigh_ins`, `weigh_in_aliases` and `user_settings` (extend the database tests).
