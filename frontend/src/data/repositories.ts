import type { DayKey, MealCategory, MealItem } from '../domain/types';
import type { Weight, WeightUnit } from '../domain/weight/units';
import type {
  CalorieGoal,
  EntryVersion,
  LogEntry,
  ProteinGoal,
  SavedFood,
  Settings,
  WeighIn,
} from './records';

// UI and domain code use these interfaces only; never IndexedDB directly (Principle III).

/**
 * A meal of 1–30 foods (feature 009). Every new entry has a meal category (FR-020); only entries from before
 * categories existed have none.
 */
export type NewEntry = Pick<LogEntry, 'dayKey' | 'loggedAt' | 'name' | 'items'> & {
  mealCategory: MealCategory;
};

/** dayKey is fixed at creation and can never be changed (travel edge case). `items` replaces all the foods. */
export type EntryPatch = Partial<Pick<LogEntry, 'name' | 'items'>> & {
  /** Never null: an entry cannot go back to Uncategorized (FR-022). */
  mealCategory?: MealCategory;
};

export interface EntryRepository {
  create(entry: NewEntry): Promise<LogEntry>;
  get(id: string): Promise<LogEntry | undefined>;
  listByDay(dayKey: DayKey): Promise<LogEntry[]>;
  listAll(): Promise<LogEntry[]>;
  /** Inclusive at both ends. */
  listByDayRange(from: DayKey, to: DayKey): Promise<LogEntry[]>;
  /**
   * Feature 009 (research R6): entries of 2 or more foods, newest first, one per distinct meal (the newest copy),
   * from the 365 days up to `today`, at most `limit`.
   */
  listRecentMeals(today: DayKey, limit: number): Promise<LogEntry[]>;
  /**
   * Interface cleanup (010): entries of one meal category, one food or many, newest first, one per distinct meal
   * (the newest copy), from the 365 days up to `today`, at most `limit`.
   */
  listRecentForMeal(today: DayKey, mealCategory: MealCategory, limit: number): Promise<LogEntry[]>;
  update(id: string, patch: EntryPatch): Promise<LogEntry>;
  delete(id: string): Promise<void>;
}

export interface SavedFoodRepository {
  /** Saves a confirmed food, matching an existing one by normalized name and unit (data-model.md). */
  upsertFromItem(item: MealItem, usedAt: string): Promise<SavedFood>;
  get(id: string): Promise<SavedFood | undefined>;
  listAll(): Promise<SavedFood[]>;
  /** Most used in the 30 days ending on `today` first (FR-029). */
  listQuickPicks(today: DayKey, limit?: number): Promise<SavedFood[]>;
}

export interface EntryVersionRepository {
  listAll(): Promise<EntryVersion[]>;
  listForEntry(entry: Pick<LogEntry, 'id' | 'versionId'>): Promise<EntryVersion[]>;
  listDeletedForDay(dayKey: DayKey): Promise<EntryVersion[]>;
  restore(versionId: string): Promise<LogEntry>;
}

export interface ProteinGoalRepository {
  /** grams must be finite and > 0, or null to clear the goal from that day on. */
  setGoal(effectiveFrom: DayKey, grams: number | null): Promise<ProteinGoal>;
  listAll(): Promise<ProteinGoal[]>;
}

/** Feature 008: the daily calorie goal, apart from the protein goal so the two never conflict (research R1). */
export interface CalorieGoalRepository {
  /** kcal must be finite, > 0 and ≤ 20,000, or null to clear the goal from that day on. */
  setGoal(effectiveFrom: DayKey, kcal: number | null): Promise<CalorieGoal>;
  /** The full history, oldest first. */
  listAll(): Promise<CalorieGoal[]>;
}

export type WeighInPatch = Pick<WeighIn, 'weight' | 'dayKey' | 'weighedAt'>;

/** Feature 011: body-weight readings, one a day. */
export interface WeighInRepository {
  /** Creates or replaces the day's weigh-in. The weight must be within its unit's bounds; the day must not be in the future. */
  saveForDay(dayKey: DayKey, weight: Weight, weighedAt: string): Promise<WeighIn>;
  /** Throws DayTakenError when another weigh-in holds the new day. */
  update(id: string, patch: WeighInPatch): Promise<WeighIn>;
  delete(id: string): Promise<void>;
  forDay(dayKey: DayKey): Promise<WeighIn | null>;
  /** Oldest day first. */
  listAll(): Promise<WeighIn[]>;
}

/** Feature 011: the account's synced settings. */
export interface SettingsRepository {
  get(): Promise<Settings | null>;
  /** 'lb' when nothing was chosen (FR-006). */
  getWeightUnit(): Promise<WeightUnit>;
  setWeightUnit(unit: WeightUnit): Promise<Settings>;
}

/**
 * Settings that only make sense on this device (feature 002). They are never synced or exported:
 * a camera ID, for example, means nothing on another device.
 */
export interface DevicePreferences {
  /** The camera last used for a snapshot, or null if none is remembered. */
  getCameraId(): Promise<string | null>;
  /** Ignores an empty ID (some browsers report none before permission). */
  setCameraId(id: string): Promise<void>;
}
