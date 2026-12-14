# Feature Specification: Weight Tracker

**Feature Branch**: `claude/weight-tracker-feature-52b9b8`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "Let's add a weight tracker. Should fit into existing design paradigm." Then: "Add it to Trends", "default the weight to lbs".

**Design**: [Weight tracker canvas](https://claude.ai/artifact/CxaAn4mhdVDBA62Uy4dFX2), agreed with the owner on 2026-12-14. It has three boards: Trends with the Weight section, Weigh-ins, and Trends before any weigh-in.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Log today's weight from Trends (Priority: P1)

The person opens the Trends tab and the first card is Weight. They type today's weight in the "Today's weight" field and press Save. The weigh-in is stored, and the card's numbers update straight away. Pounds are the default, and a kg/lb switch next to the field lets them use kilograms. The app remembers their choice and shows every weight in it.

**Why this priority**: Nothing else in the feature works without weigh-ins. Logging one is also the action the person repeats most, so it has to be quick.

**Independent Test**: On a fresh account, open Trends, type 177.3, press Save. Check that the card shows Latest 177.3 lb and "Last weighed today, 177.3 lb". Then reload the app and check that the weigh-in is still there.

**Acceptance Scenarios**:

1. **Given** no weigh-ins, **When** the person opens Trends, **Then** the Weight card shows a short tip (weigh in a few times a week, at the same time of day; the average line appears after the third weigh-in), the log field, and the switch set to lb. Save stays unavailable until a number is entered.
2. **Given** the log field holds 177.3 and the unit is lb, **When** the person presses Save, **Then** a weigh-in of 177.3 lb is stored for today at the current time, and the card shows it as Latest without a reload.
3. **Given** today already has a weigh-in, **When** the person opens Trends, **Then** the field shows today's weight, and saving a new number replaces today's weigh-in instead of adding a second one.
4. **Given** the field holds 0, a negative number, text, or a value outside the allowed range, **When** the person presses Save, **Then** nothing is stored, and the person is told the allowed range in the current unit.
5. **Given** the unit is lb, **When** the person switches it to kg, **Then** every weight in the app (the field, stats, chart axis, Weigh-ins list) shows in kg. The choice is still kg after a reload and on the person's other devices.
6. **Given** the person is offline, **When** they save a weigh-in, **Then** it is stored and shown at once, it syncs when the device reconnects, and the existing sync status shows it as not yet synced in the meantime.

---

### User Story 2 - See the weight trend (Priority: P1)

Under the shared 7/30/90-day range buttons, the Weight card shows three numbers for the selected range: Latest weight, 7-day average, and the change over the range. Below them is a chart that draws each weigh-in as a dot, with a 7-day average line over the dots. Day-to-day weight jumps around, so the average line shows the real direction. The food trends that were already on Trends follow under a "Food" heading, unchanged.

**Why this priority**: Seeing the direction over time is why people track weight. Without it, a weigh-in is just a number.

**Independent Test**: Seed weigh-ins over 30 days that fall from about 181.7 lb to 177.3 lb. Choose 30 days and check that the dots and average line fall left to right, that Latest is 177.3 lb, and that the change is negative and matches the hand-computed value. Switch to 7 days and check that the chart and change cover only the last 7 days.

**Acceptance Scenarios**:

1. **Given** weigh-ins on many days in the last 30, **When** the person picks 30 days, **Then** the chart shows one dot per weigh-in in that range, and the stats show Latest, 7-day average, and "30-day change".
2. **Given** the same data, **When** the person picks 7 or 90 days, **Then** the chart, the change and its label ("7-day change", "90-day change") follow the range. The food trends below switch to the same range as they do today.
3. **Given** fewer than three weigh-ins in total, **When** the person views the card, **Then** the dots show but no average line is drawn, and the 7-day average reads "–".
4. **Given** fewer than two weigh-ins in the selected range, **When** the person views the card, **Then** the change reads "–" instead of a number.
5. **Given** days with no weigh-in, **When** the chart is drawn, **Then** those days have no dot. They are never treated as zero, and the average line passes over them.
6. **Given** any chart, **When** a screen reader reaches it, **Then** it announces a text summary (range, first and last weight, and the change). The exact values are also reachable as text on the Weigh-ins screen.
7. **Given** weight went down over the range, **When** the change is shown, **Then** it shows with a minus sign. The app shows the direction plainly and never judges a loss or gain as good or bad by colour alone.

---

### User Story 3 - Review, correct and delete weigh-ins (Priority: P2)

A "Weigh-ins ›" link on the Weight card opens a Weigh-ins screen, with Back returning to Trends. It lists every weigh-in, newest first and grouped by month. Each row shows the day, the time, the weight, and the change from the weigh-in before it. Tapping a row lets the person change its weight, day or time, or delete it. That is also how they record a weigh-in they forgot to log on the day.

**Why this priority**: Mistyped weights happen and skew the trend, so the person needs a way to fix them. But logging and viewing the trend come first.

**Independent Test**: With weigh-ins of 178.1, 177.3 and 177.7 lb on three days, open Weigh-ins and check the order, the month headings and the changes (−0.8, +0.4). Change 177.3 to 177.0 and check the list and the Trends card both update. Delete it and check that it disappears from both, and from a second device after sync.

**Acceptance Scenarios**:

1. **Given** weigh-ins in December and November, **When** the person opens Weigh-ins, **Then** they see a December group and a November group, newest first. Each row shows the day, time, weight, and change from the previous weigh-in. The oldest weigh-in has no change.
2. **Given** a weigh-in, **When** the person taps it and changes the weight, **Then** the new value replaces the old one everywhere, including the changes on the rows next to it and the Trends card.
3. **Given** a weigh-in, **When** the person moves it to another day that has no weigh-in, **Then** it moves there, and the list and chart reorder.
4. **Given** a weigh-in, **When** the person moves it to a day that already has one, **Then** the move is refused with a message naming that day.
5. **Given** a weigh-in, **When** the person deletes it, **Then** it disappears from the list and the chart, and it does not come back from another device's older copy.
6. **Given** a future day or time, **When** the person tries to save a weigh-in with it, **Then** the save is refused.

---

### Edge Cases

- **Unit conversion**: switching units never changes the stored weights. Values convert for display only and are rounded to one decimal place there. Switching lb → kg → lb shows the original number again.
- **Bounds**: the allowed range is 20–700 lb, which is about 9.1–317.5 kg. A value outside it is rejected with the range shown in the current unit.
- **Decimals**: up to one decimal place can be entered. Both "177.3" and "177,3" are accepted where the device's locale uses a decimal comma.
- **Midnight**: when the day changes while Trends is open, the field clears for the new day, and "Last weighed" names yesterday.
- **Large gaps**: a 90-day range with weigh-ins only at its two ends draws two dots. The change uses those two, and no line is drawn across a gap longer than 7 days with no weigh-ins.
- **Same day on two devices offline**: if both devices log a weigh-in for the same day before syncing, the day ends up with one weigh-in on every device. Which one stays follows the conflict rule set in the plan, which must not depend on device clocks.
- **Time zones**: a weigh-in belongs to the local day it was logged on, the same rule food entries use.
- **No food data, only weight**: Trends shows the Weight card normally. The Food section shows its existing "Nothing logged in these days" message.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The Trends screen MUST show a Weight card first, directly under the range buttons it shares with the food trends. The existing food trends MUST follow under a "Food" heading, otherwise unchanged.
- **FR-002**: The Weight card MUST let the person enter today's weight and save it in at most two interactions after typing the number (Save, plus a unit change if needed).
- **FR-003**: The system MUST keep at most one weigh-in per local day. Saving when today already has one MUST replace it.
- **FR-004**: The system MUST reject a weight outside 20–700 lb (or the same range in kg), a non-number, a value with more than one decimal place, or a weigh-in dated in the future. Nothing is stored, and the message names the allowed range in the current unit.
- **FR-005**: Each weigh-in MUST store its weight with an explicit unit, at full precision, plus the local day and time it applies to. Display MUST round to one decimal place.
- **FR-006**: The person MUST be able to choose lb or kg. The default MUST be lb. The choice MUST persist across reloads, MUST apply to every weight shown in the app, and MUST follow the person to their other devices.
- **FR-007**: The card MUST show Latest weight (the most recent weigh-in, whatever the range), 7-day average, and the change over the selected range. The change's label MUST name the range, for example "30-day change".
- **FR-008**: The 7-day average for a day MUST be the mean of the weigh-ins in the 7 local days ending on that day. Days without a weigh-in are left out, never counted as zero. The stat shows the average as of the latest weigh-in, and needs at least three weigh-ins in total to show a value.
- **FR-009**: The change over a range MUST be the 7-day average at the last weigh-in in the range minus the 7-day average at the first weigh-in in the range. It shows "–" when the range has fewer than two weigh-ins.
- **FR-010**: The chart MUST draw each weigh-in in the selected range as a dot and the 7-day average as a line. The line MUST NOT span a gap of more than 7 days with no weigh-ins. Days with no weigh-in MUST NOT be drawn as zero.
- **FR-011**: The chart MUST have a text alternative stating the range, the first and last weight, and the change. It MUST NOT depend on colour alone to tell dots from the average line.
- **FR-012**: The card MUST show "Last weighed <day>, <weight>" when at least one earlier weigh-in exists.
- **FR-013**: Before the first weigh-in, the card MUST show the tip from Story 1 and the log field, with Save unavailable until a number is entered.
- **FR-014**: A "Weigh-ins" link on the card MUST open a Weigh-ins screen that returns to Trends with Back and keeps the Trends tab lit.
- **FR-015**: The Weigh-ins screen MUST list every weigh-in, newest first and grouped by calendar month. Each row shows the day, time, weight, and change from the previous weigh-in.
- **FR-016**: The person MUST be able to change a weigh-in's weight, day and time, and to delete it. Moving it onto a day that already has a weigh-in MUST be refused with a message.
- **FR-017**: Weigh-ins and the unit choice MUST sync across the person's devices and work offline, the same way food entries and goals do. That includes recorded deletions and showing changes that have not synced yet.
- **FR-018**: Weigh-ins MUST be included in the person's data export, and MUST be deleted when the person's account is removed.
- **FR-019**: A person MUST never be able to see or change another person's weigh-ins.
- **FR-020**: The new screens MUST use the app's existing look: colours, cards, buttons, header calorie and protein bars, and tab bar. They MUST work at 360 px wide and on desktop, with touch targets of at least 44×44 px.

### Key Entities

- **Weigh-in**: one body-weight reading belonging to one person. It has a weight with an explicit unit, the local day and time it applies to, and created/updated times. A deletion is recorded so it reaches every device. There is at most one per person per local day.
- **Weight unit preference**: the person's choice of lb or kg for showing and entering weights. It defaults to lb and is kept with the person's account so every device uses it.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From opening the app, a person can log today's weight in under 10 seconds, with no more than 3 taps plus typing the number.
- **SC-002**: The 7-day average, the change and every displayed conversion match hand-computed reference values to one decimal place for a fixed set of sample weigh-ins.
- **SC-003**: A weigh-in saved, edited or deleted on one device appears the same way on a second signed-in device within the time the app already takes to sync food entries.
- **SC-004**: A weigh-in logged offline is never lost. After the device reconnects, it appears on the server and on the person's other devices.
- **SC-005**: Both Weight screens are fully usable at 360 px wide and on desktop, and every control can be reached by keyboard and by touch.
- **SC-006**: The food trends on Trends look and behave as they did before this feature, apart from their new "Food" heading.

## Assumptions

- **One per day**: a single daily reading is enough for trend tracking. Saving twice in a day replaces the first reading rather than keeping both.
- **The unit follows the account**: the person's unit choice is kept with their account rather than per device, so every device shows the same numbers. It is a display preference, not a per-weigh-in setting.
- **No weight goal**: a target weight is out of scope for this feature and could come later. The change is shown neutrally, without judging loss or gain.
- **No food link**: weight is not combined with calorie data (for example, estimated energy balance) in this feature.
- **Only the trends ranges**: weight uses the existing 7/30/90-day ranges. The "1 year" range from an early design draft is not included.
- **Backdating through edits**: a missed weigh-in is added for an earlier day by logging it and then editing its day on the Weigh-ins screen. There is no separate "log for another day" control on the card.
- **Reuses existing infrastructure**: sync, offline storage, the sync status indicator, export and account removal already exist (features 007 and 006). Weigh-ins plug into them like goals do.
- **More stays as it is**: the More menu is unchanged. Weight is reached only from Trends.
