# Feature Specification: Meal Entries and Quick Re-add

**Feature Branch**: `009-meal-entries`

**Created**: 2026-12-07

**Status**: Draft

**Input**: User description: "add meals to `Breakfast`, `Lunch`, `Dinner`, `Snacks`. Meal entries are accounted for as a singular entry in a database table. I should be able to reference a previous meal entry and quick add it as another entry. For example I add *chips*, *dip* and *ham sandwhich* and the total is 540 calories with 12 grams of protein; then the next day I go to add that same entry selecting the recent meal entry"

## Context

Feature 007 gave every log entry one meal category (Breakfast, Lunch, Dinner, Snacks, or Uncategorized for
older entries) and groups the day by meal with a subtotal. Each entry is still a single food. When an
estimate with several items is confirmed (for example "chips, dip and a ham sandwich"), each item becomes
its own entry, and the only way to log something again is to re-log one saved food at a time.

This feature makes a **meal** a single entry: one record in a meal category that holds the foods that make
it up and their combined total. A meal logged before can be found in a list of recent meals and added again,
whole, as a new entry in one quick step.

## Clarifications

### Session 2026-12-07

- Q: What counts as one meal: one logging action, everything in a category on a day, or the user's choice
  each time? → A: One logging action. Everything confirmed together is one meal entry, a category can hold
  several meals in a day, and more foods can be added to a logged meal by editing it.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Log several foods as one meal (Priority: P1)

At lunch I describe "chips, dip and a ham sandwich". The estimate shows the three items and a combined total
of 540 kcal and 12 g protein. When I confirm, my day shows **one** Lunch entry for the meal with its total,
and I can open it to see the three foods inside.

**Why this priority**: Every later story depends on a meal existing as one entry. On its own it already
makes the day easier to read, because a meal shows as one line instead of several.

**Independent Test**: Confirm a three-item estimate in Lunch and check that the day shows one entry whose
total is the sum of the three items, that the day's totals rise by exactly that amount, and that opening the
entry lists the three items.

**Acceptance Scenarios**:

1. **Given** an estimate with three items, **When** I confirm it in Lunch, **Then** exactly one meal entry
   is added to Lunch, its totals equal the sum of the three items, and the day's and Lunch's totals rise by
   the same amount.
2. **Given** a meal entry, **When** I open it, **Then** I see each food with its amount and macros, and the
   meal's total.
3. **Given** an estimate with one item, **When** I confirm it, **Then** it is logged as one entry, as today.
4. **Given** I am reviewing a multi-item estimate, **When** I set the meal category, **Then** that single
   category applies to the whole meal.
5. **Given** I have built a meal by hand (Manual) with several foods, **When** I save it, **Then** it is
   logged as one meal entry in the same way as an AI estimate.

---

### User Story 2 - Re-add a recent meal as a new entry (Priority: P1)

The next day I want the same lunch. Next to the input I see my recent meals, including "Chips, dip, ham
sandwich · 540 kcal · 12 g protein". I pick it and confirm. A new Lunch entry with the same foods and totals
is added to today. Yesterday's entry is unchanged.

**Why this priority**: Re-adding a whole meal is the main value the user asked for. It removes re-typing or
re-estimating a meal that is eaten often, and it does not ask the AI again.

**Independent Test**: Log a meal on one day. On the next day re-add it from the recent meals list, count the
interactions, and check that the new entry has the same foods and totals, is on today, and that the original
entry has not changed.

**Acceptance Scenarios**:

1. **Given** I logged a meal earlier, **When** I am on Today, **Then** it appears in a recent meals list
   showing its name, total calories and protein.
2. **Given** I pick a recent meal, **When** I confirm, **Then** a new meal entry with the same foods, amounts
   and totals is added to today, with no AI request.
3. **Given** I pick a recent meal, **When** the confirmation appears, **Then** its meal category is pre-filled
   from the current time of day, and I can change it before confirming.
4. **Given** I re-added a meal, **When** I later edit or delete either the new or the original entry,
   **Then** the other entry is not affected.
5. **Given** I re-add a meal, **When** I count the interactions from the main screen, **Then** it takes no
   more than 3.
6. **Given** I have never logged a meal, **When** I am on Today, **Then** no recent meals list is shown.

---

### User Story 3 - Adjust a meal before or after re-adding it (Priority: P2)

Today I skipped the dip. When I re-add yesterday's lunch I remove the dip, or change the sandwich to half, and
the meal's total updates before I confirm. I can also open a logged meal later and change, add or remove its
foods.

**Why this priority**: Repeated meals are rarely identical. Without adjustment the user would re-add and then
fix the entry, which works but is slower.

**Independent Test**: Re-add a recent meal, remove one food and halve another before confirming, and check
the logged meal's total. Then edit a logged meal and check that the day's totals follow.

**Acceptance Scenarios**:

1. **Given** I picked a recent meal, **When** I remove a food or change its amount before confirming,
   **Then** the meal total updates and the logged entry contains only what I confirmed, with macros scaled to
   the new amount.
2. **Given** a logged meal, **When** I edit, add or remove one of its foods, **Then** the meal's total and the
   day's totals update immediately.
3. **Given** a logged meal, **When** I remove its last food, **Then** I am asked whether to delete the whole
   entry instead, and nothing is saved until I choose.
4. **Given** I change the meal's category, **When** I save, **Then** the whole meal moves to that category.

---

### User Story 4 - Name a meal (Priority: P3)

A meal is named from its foods by default ("Chips, dip, ham sandwich"). I can rename it ("Usual lunch") so it
is easy to find in recent meals.

**Why this priority**: Helpful when many meals look alike, but the default name already works.

**Independent Test**: Rename a logged meal and check that the new name shows in the day view and in recent
meals.

**Acceptance Scenarios**:

1. **Given** I log a meal without naming it, **When** it is saved, **Then** its name lists its foods in order,
   shortened to fit on one line in lists.
2. **Given** a logged meal, **When** I rename it, **Then** the new name shows in the day view and in recent
   meals, and re-adding it carries the name across.

### Edge Cases

- **Re-adding while an estimate card is open**: As with lookups today, the open card must be confirmed or
  discarded first, so only one pending addition exists at a time.
- **Re-adding offline**: Works fully offline, because it needs no AI request. The new entry syncs when the
  device reconnects.
- **Original meal deleted**: A meal deleted from the log disappears from recent meals. Meals already re-added
  from it are unaffected.
- **Same meal re-added many times**: Recent meals shows it once, as the most recently logged copy, not once per
  copy.
- **Recent meals on another device**: The list is the same on every device the user signs in on, after sync.
- **Existing single-food entries**: Entries logged before this feature stay as they are and count as
  one-food entries. They are not merged into meals.
- **Midnight passes during a re-add**: The entry goes on the day it is confirmed, following the existing day
  rules.
- **Meal with a flagged item**: A food whose values carried an accepted plausibility warning keeps that record
  when re-added; it does not need to be accepted again because its values were already confirmed.
- **Very large meals**: A meal can hold at most 30 foods. Adding more is refused with a clear message.
- **Long meal names**: Truncated to one line in lists, shown in full when the meal is opened.

## Requirements *(mandatory)*

### Functional Requirements

**Meal entries**

- **FR-001**: The system MUST store a meal as a single log entry that holds one or more foods. Each food has a
  name, amount with unit, calories, protein, carbs, fat and data source (AI, AI-edited or manual).
- **FR-002**: A meal entry MUST have exactly one meal category (Breakfast, Lunch, Dinner or Snacks), which
  applies to all of its foods. The category rules of feature 007 (time-of-day pre-fill, changeable, no new
  Uncategorized entries) apply to meal entries.
- **FR-003**: A meal entry's totals MUST always equal the sum of its foods. Day and meal-category totals MUST
  count each meal entry once, with its totals.
- **FR-004**: One logging action MUST create one meal entry: everything confirmed together (an estimate with
  all its items, a manual meal, or a re-added meal) becomes one meal entry. A category MAY hold several meal
  entries on the same day. A food logged later MUST NOT join an existing meal automatically; the user adds it
  to a logged meal by editing that meal (FR-008).
- **FR-005**: The Manual method MUST allow entering several foods and saving them as one meal entry.
- **FR-006**: A meal entry MUST have a name. By default it lists its foods in order; the user MUST be able to
  rename it.
- **FR-007**: Users MUST be able to open a meal entry and see each of its foods with amount and macros.
- **FR-008**: Users MUST be able to edit a meal entry: change its name and category, and add, edit or remove
  foods. Removing the last food MUST ask the user to delete the whole entry instead.
- **FR-009**: Deleting a meal entry MUST remove it and all of its foods from the day in one action, and it
  MUST be restorable through the existing entry history (feature 007).
- **FR-010**: A meal entry MUST hold at most 30 foods.

**Recent meals and quick re-add**

- **FR-011**: The main screen MUST show up to 5 of the user's most recently logged meal entries with more than
  one food, each with its name, total calories and protein, when any exist. The full list of recent meals
  MUST be reachable from the main screen.
- **FR-012**: Recent meals MUST show each distinct meal once (the most recent copy), MUST exclude deleted
  entries, and MUST be the same on every device the user signs in on.
- **FR-013**: Picking a recent meal MUST create a new, independent meal entry on the current day with the same
  name, foods, amounts and totals, without an AI request. The category MUST be pre-filled from the current time
  and changeable.
- **FR-014**: Before confirming a re-add, the user MUST be able to remove foods and change their amounts, with
  macros scaling in proportion to the amount.
- **FR-015**: Re-adding an unchanged recent meal MUST take no more than 3 interactions from the main screen.
- **FR-016**: Editing or deleting a re-added entry MUST NOT change the entry it was copied from, and the
  reverse.
- **FR-017**: Re-adding a meal MUST work offline.

**Data and compatibility**

- **FR-018**: Meal entries, their foods and their names MUST sync across the user's devices with the same
  offline, conflict and history behaviour as other log entries (feature 007). A meal and its foods MUST sync
  and resolve conflicts as one unit, so a device never shows a meal with only some of its foods.
- **FR-019**: Entries logged before this feature MUST keep their values and appear as one-food entries.
- **FR-020**: Foods inside meals MUST keep updating the saved foods used by single-food quick picks, as
  confirmed foods do today.
- **FR-021**: Data export MUST include each meal entry with its name, category and foods.
- **FR-022**: All of the above MUST work on phone and desktop, by touch and keyboard.

### Key Entities

- **Meal Entry**: one logged meal on a given day. Has a name, a meal category, the day it belongs to, when it
  was logged, and one or more meal foods. Its totals are the sum of its foods. It may record which meal entry
  it was re-added from. Owned by exactly one user. Replaces the single-food Log Entry; a single-food entry is a
  meal entry with one food.
- **Meal Food**: one food inside a meal entry. Has a name, amount with unit, calories, protein, carbs, fat, data
  source and an optional link to a saved food. Belongs to exactly one meal entry.
- **Recent Meal**: a view over the user's meal entries with more than one food, newest first, with repeats of
  the same meal shown once. Not stored separately.
- **Saved Food**, **Meal Category**, **Entry Version**: as defined in feature 007. An entry version holds the
  whole meal, foods included.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A previously logged meal can be re-added to today in 3 or fewer interactions from the main
  screen, and in under 10 seconds.
- **SC-002**: In 100% of tested add, edit, re-add and delete cases, each meal's total equals the sum of its
  foods, and the day's totals equal the sum of its meal entries.
- **SC-003**: A three-food meal shows as one line in the day view, so the day has as many lines as meals
  logged.
- **SC-004**: Re-adding a meal sends 0 AI requests.
- **SC-005**: After sync, the recent meals list and every meal's foods are identical on every device where the
  user is signed in, including after edits made offline.
- **SC-006**: 100% of entries logged before this feature keep their values and day totals after the change.

## Assumptions

- The four meal categories, their time-of-day pre-fill windows and the Uncategorized rule are reused from
  feature 007 unchanged.
- "The same meal" for de-duplicating recent meals means the same name and the same foods with the same
  amounts. A meal edited after re-adding counts as a different meal.
- Recent meals list only meals with two or more foods; single foods are already covered by quick picks.
- Re-adding always logs onto today. Logging onto a past day is out of scope, as it is today.
- Foods inside a meal keep the data source and accepted warnings they had when first confirmed; re-adding does
  not ask for confirmation of each food again.
- Pinning or naming favourite meals beyond renaming, meal templates that are not logged, and repeating a whole
  day are out of scope.
- Only food data (no log history) is ever sent to the AI, as today; re-adding sends nothing to the AI.
