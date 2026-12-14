# UI Contract: Weight on Trends

**Design**: [Weight tracker canvas](https://claude.ai/artifact/CxaAn4mhdVDBA62Uy4dFX2) | **Spec**: [spec.md](../spec.md) | **Research**: [R7–R9](../research.md)

Every control uses the existing tokens and classes (`.card`, `button`, `button.primary`, `.option-list`, `.badge`, the `--accent` and `--muted` colours, and `--touch` 44 px targets), in light and dark. The header calorie and protein bars and the tab bar are unchanged.

## Trends (`view = 'trends'`)

In order:

1. **Range group**: the existing `role="group" aria-label="Range"` buttons for 7, 30 and 90 days, with `aria-pressed`. They drive both sections.
2. **`<section aria-label="Weight">` card**:
   - The heading "Weight", with a "Weigh-ins" link (chevron) that opens `weighIns`.
   - A `<dl>` of three stats: **Latest** (`177.3 lb`), **7-day average**, and **N-day change**, where N is the range (`−4.0 lb`, `+0.6 lb`, or `–`). The sign is always shown, and the colour is neutral.
   - `WeightChart`: `<svg role="img" aria-label="Weight over 30 days: from 181.7 lb to 177.3 lb, 7-day average down 4.0 lb">`. It draws hollow dots for weigh-ins and an accent line for the 7-day average, with 2–3 labelled gridlines in the display unit and a legend (dot "Weigh-in", line "7-day average"). It is hidden when the range has no weigh-ins, and replaced by "No weigh-ins in these days."
   - The log row:
     - an `<input inputmode="decimal">` labelled "Today's weight";
     - a `role="group" aria-label="Unit"` pair of `kg`/`lb` toggle buttons with `aria-pressed`;
     - `button.primary` Save, disabled while the field is empty or invalid.

     The validation message sits under the row with `role="alert"`: "Enter a weight between 20 and 700 lb" (or "9.1 and 317.5 kg").
   - "Last weighed Sat 12 Dec, 177.7 lb." appears when an earlier weigh-in exists.
   - **Empty state** (no weigh-ins at all): the heading, the tip text, and the log row. There are no stats, chart or link.
3. **`<section aria-label="Food">`** with heading "Food": today's averages, charts and table, unchanged.

## Weigh-ins (`view = 'weighIns'`)

- Title "Weigh-ins". Back (`.back-button`) returns to `trends`, and the Trends tab stays `aria-current="page"`.
- One `<h2>` per calendar month, newest first, each followed by an `.option-list` of rows. A row is a button showing the day ("Today", "Sat 12 Dec"), the time, the change from the previous weigh-in (`−0.4`, none for the oldest) and the weight.
- Activating a row opens the inline editor in place with the `Expand` animation. The editor has:
  - weight (with the unit toggle), day (`<input type="date">`, max today) and time;
  - Save, Delete and Cancel buttons.

  Moving onto a day that already has a weigh-in shows "There's already a weigh-in on Thu 10 Dec." and does not save. Delete removes the row at once. As with entries, there is no confirmation dialog.
- With no weigh-ins the list reads "No weigh-ins yet." and offers a link back to Trends.

## Desktop (≥ 960 px)

The same content, in the existing centred 720 px column beside the sidebar. No separate layout.

## Tests that pin this contract

- **Component**: `WeightCard` (empty, one, three or more weigh-ins; unit toggle; invalid input; Save replaces today's), `WeightChart` (segment breaks, aria-label), `WeighInList` (grouping, deltas, edit, move refusal, delete), `TrendsView` (order: Weight before Food), `App` (Weigh-ins Back, Trends tab lit).
- **e2e**: `weight.spec.ts` covers logging, switching unit, editing and deleting, the 360 px layout, touch targets and a two-context sync.
