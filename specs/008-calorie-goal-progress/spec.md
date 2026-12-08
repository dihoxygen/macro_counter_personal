# Feature Specification: Calorie Goal and Progress Bar

**Feature Branch**: `claude/calorie-goal-progress-bar-f4cfa0`

**Created**: 2026-11-20

**Status**: Draft

**Input**: User description: "Let's add a calorie goal, with a progress bar on the top of the app. In this feature I also want to remove the intro animation."

## Clarifications

### Session 2026-11-20

- Q: Should the calorie bar be pinned on every screen or only on the main Today screen? → A: Every screen of the signed-in app, always showing today's progress.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Set a daily calorie goal (Priority: P1)

Today the person can set a daily protein goal. They also want a daily calorie target, set in the same place. They enter a number of calories, save it, and from then on the app measures each day's logged calories against it. They can change it or clear it later. Like the protein goal, a change applies from today on, and earlier days keep the goal they had.

**Why this priority**: The progress bar has nothing to measure against without a goal, so this comes first.

**Independent Test**: Open goal settings, enter 2,200 kcal, save, then reopen settings and see 2,200 kcal. The next day, change it to 2,000 and check that today's goal is 2,000 while yesterday's goal is still 2,200. (Seeing that in Previous days comes with Story 2.) Clear it and check that no calorie goal is set.

**Acceptance Scenarios**:

1. **Given** no calorie goal is set, **When** the person enters 2,200 kcal in goal settings and saves, **Then** today's calorie goal is 2,200 kcal.
2. **Given** a calorie goal of 2,200 kcal set before today, **When** the person changes it to 2,000 kcal today, **Then** today and later days use 2,000 kcal and earlier days keep 2,200 kcal.
3. **Given** a calorie goal is set, **When** the person clears it, **Then** no calorie goal applies from today on, and earlier days keep theirs.
4. **Given** goal settings is open, **When** the person enters 0, a negative number, or nothing and saves, **Then** the goal is not saved and the person is told to enter a calorie goal greater than 0.
5. **Given** a protein goal is set, **When** the person saves a calorie goal, **Then** the protein goal is unchanged, and the reverse also holds.
6. **Given** the person is signed in on two devices, **When** they set a calorie goal on one device, **Then** it appears on the other device the same way the protein goal does.

---

### User Story 2 - See calorie progress at the top of the app (Priority: P1)

With a calorie goal set, the person sees a calorie progress bar at the top of the app. It fills as they log food during the day, and shows how many calories they've logged, the goal, and how many are left. When they go over the goal, the bar shows it plainly and says by how much.

**Why this priority**: This is what the person asked for. A goal is only useful if they can see where they stand at a glance.

**Independent Test**: With a 2,000 kcal goal, log a 500 kcal food and check the bar shows 500 of 2,000 kcal, 1,500 left, and a quarter filled. Log 1,700 kcal more and check the bar is full, marked as over, and says 200 kcal over.

**Acceptance Scenarios**:

1. **Given** a 2,000 kcal goal and nothing logged today, **When** the person opens the app, **Then** the bar at the top shows 0 of 2,000 kcal, 2,000 left, and is empty.
2. **Given** a 2,000 kcal goal, **When** the person logs a 500 kcal food, **Then** the bar shows 500 of 2,000 kcal, 1,500 left, and is a quarter filled, without reloading.
3. **Given** a 2,000 kcal goal and 1,900 kcal logged, **When** the person logs 300 kcal more, **Then** the bar is full, is shown in a distinct "over" state, and says 200 kcal over.
4. **Given** a 2,000 kcal goal, **When** the person edits or deletes a logged entry, **Then** the bar updates to the new total.
5. **Given** an open estimate the person has not confirmed yet, **When** the bar is shown, **Then** the estimate's calories are shown as pending, set apart from logged calories, and are not counted as logged.
6. **Given** no calorie goal is set, **When** the person opens the app, **Then** no calorie bar is shown on any screen, and a small prompt on the Today screen to set a calorie goal takes them to goal settings.
7. **Given** a 2,000 kcal goal and 500 kcal logged today, **When** the person opens Previous days, Trends, Goals, Recent foods or Account, **Then** the same bar stays pinned at the top showing today's 500 of 2,000 kcal, even while they look at another day.
8. **Given** the day changes at midnight while the app is open, **When** the new day starts, **Then** the bar shows the new day's total against the new day's goal.

---

### User Story 3 - Open straight to the app with no intro (Priority: P2)

The person opens the app and lands on the main screen right away. The branded intro animation that used to play first (feature 005) no longer appears.

**Why this priority**: It's a small change, but it removes a wait every time the app opens, which helps fast logging.

**Independent Test**: Open the app in a new browser session and check the main screen appears straight away with no intro, logo animation or skip control.

**Acceptance Scenarios**:

1. **Given** a new browser session, **When** the person opens the app, **Then** the main screen (or sign-in, if signed out) appears with no intro animation.
2. **Given** the device asks for reduced motion, **When** the person opens the app, **Then** there is no still logo screen either; the app appears at once.
3. **Given** the app is open, **When** the person reloads it or opens a direct link, **Then** no intro plays.

---

### Edge Cases

- **Large totals**: a day far over the goal (for example 6,000 kcal against 2,000) keeps the bar full and shows the exact amount over; the bar never overflows its space.
- **Very small goals**: a goal of 1 kcal is allowed; any logged food shows as over.
- **Decimal entry**: a goal like 2,150.5 kcal is accepted, kept at full precision, and shown rounded to a whole number.
- **Unrealistic goals**: a goal above 20,000 kcal is rejected with a message, the same way protein goals have an upper limit.
- **Entries with no calorie value**: entries with missing calories count as 0 toward the bar, as they already do in today's totals.
- **Past days**: Previous days shows each day's calories against the calorie goal that applied that day, or no goal if none did.
- **Offline**: setting, changing or clearing the goal works offline and syncs later, like the protein goal.
- **Narrow screens**: on a 360 px wide phone the bar and its text fit without clipping or sideways scrolling.
- **Leftover intro state**: a browser that still has a record of the intro having played sees no difference; nothing breaks.

## Requirements *(mandatory)*

### Functional Requirements

**Calorie goal**

- **FR-001**: People MUST be able to set a daily calorie goal, in kilocalories, from the same goal settings screen as the protein goal.
- **FR-002**: The calorie goal MUST be greater than 0 and no more than 20,000 kcal. Other values MUST be rejected with a message saying what is allowed.
- **FR-003**: People MUST be able to change or clear the calorie goal. A change or clear MUST apply from today on; earlier days keep the goal that applied to them.
- **FR-004**: The calorie goal and the protein goal MUST be independent: setting, changing or clearing one MUST NOT change the other.
- **FR-005**: The calorie goal MUST be stored and synced across the person's devices in the same way as the protein goal, including working offline.
- **FR-006**: The calorie goal MUST be included in the data export alongside the protein goal.

**Progress bar**

- **FR-007**: When today has a calorie goal, the app MUST show a calorie progress bar pinned at the top of every screen of the signed-in app (Today, Recent foods, Previous days, Trends, Goals and Account), above that screen's own header and content. It always shows today's progress, whichever screen is open, and stays in view when the screen scrolls. It is not shown on sign-in or account setup screens.
- **FR-008**: The bar MUST show calories logged today, the goal, and calories left, and fill in proportion to logged calories over the goal.
- **FR-009**: When logged calories exceed the goal, the bar MUST be shown full, in a visually distinct "over" state that does not rely on colour alone, and MUST state how many calories over.
- **FR-010**: The bar MUST update straight away when entries are logged, edited, deleted or restored, and when changes arrive from another device.
- **FR-011**: Calories from an open, unconfirmed estimate MUST be shown as pending, set apart from logged calories, and MUST NOT be counted as logged.
- **FR-012**: When today has no calorie goal, no calorie bar is shown on any screen, and the Today screen MUST offer a way to set one that leads to goal settings.
- **FR-013**: The bar MUST be readable by assistive technology as a progress indicator, with its current value and the goal.
- **FR-014**: Calorie progress (logged, left, over, filled share) MUST be calculated by the same kind of tested nutrition logic as protein progress, and rounded only for display.
- **FR-015**: The existing protein goal and protein progress display MUST keep working as before.

**Intro removal**

- **FR-016**: The app MUST open directly to its first screen with no intro animation, still logo or skip control, in every case, including new sessions and reduced-motion devices.
- **FR-017**: The intro feature MUST be removed entirely rather than hidden, so that none of it is loaded or run when the app opens.

### Key Entities

- **Calorie goal**: a person's daily calorie target in kilocalories, or "no goal". Like the protein goal, it has a day from which it applies, so the goal for any day is the most recent one set on or before that day. Belongs to one person and syncs across their devices.
- **Daily calorie progress**: derived, not stored. For a given day: calories logged, the goal that applied, calories left, calories over, and the share of the goal reached.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person can set a calorie goal from the main screen in under 30 seconds.
- **SC-002**: After logging food, the person can tell how many calories they have left in under 2 seconds by looking at the top of the main screen, without scrolling.
- **SC-003**: The calories shown on the bar always equal the day's calorie total shown in the totals panel.
- **SC-004**: A goal set on one device appears on the person's other signed-in devices on their next sync, as the protein goal does today.
- **SC-005**: Opening the app shows a usable first screen with no intro delay; the 10-second intro wait (or the tap to skip it) is gone in 100% of sessions.
- **SC-006**: The bar and its text fit on screens from 360 px wide up to desktop sizes with no clipping or sideways scrolling.

## Assumptions

- The goal settings screen grows to hold both goals; its title changes from "Protein goal" to "Goals". The protein goal stays the app's main focus, and the protein display is not moved or changed.
- Calories are in kilocalories (kcal), matching how the app already shows calories.
- Going over the calorie goal is shown as information, not as an error or a failure; the wording is neutral ("200 kcal over").
- There is no default calorie goal and no suggestion based on body weight, age or activity; the person enters their own number.
- The upper limit of 20,000 kcal is a guard against typing mistakes, not a health limit.
- The calorie goal reuses the existing sync, offline and export behaviour of the protein goal; the server will need to store it, which is already allowed by the constitution's synced-data principle.
- Feature 005's spec and planning documents stay in `specs/` as history; only the running feature is removed.
- Trends views are out of scope; showing calorie goals on trend charts can come later.
