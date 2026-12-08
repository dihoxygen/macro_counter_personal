import type { LogEntry } from './records';
import type { EntryRepository, NewEntry, SavedFoodRepository } from './repositories';

/** Confirms foods into the log and remembers each one for quick re-logging (FR-014). */
export class LogService {
  private readonly entries: EntryRepository;
  private readonly savedFoods: SavedFoodRepository;

  constructor(entries: EntryRepository, savedFoods: SavedFoodRepository) {
    this.entries = entries;
    this.savedFoods = savedFoods;
  }

  /**
   * Logs one meal (feature 009): each food is saved first, so the meal's item can link to it, since quick picks count
   * uses by this link (007 research R18). Then the meal is created as one entry.
   */
  async confirmMeal(meal: NewEntry): Promise<LogEntry> {
    const items = [];
    for (const item of meal.items) {
      const food = await this.savedFoods.upsertFromItem(item, meal.loggedAt);
      items.push({ ...item, savedFoodId: food.id });
    }
    return this.entries.create({ ...meal, items });
  }

  /** Several meals, in order. */
  async confirmEntries(meals: readonly NewEntry[]): Promise<LogEntry[]> {
    const created: LogEntry[] = [];
    for (const meal of meals) created.push(await this.confirmMeal(meal));
    return created;
  }
}
