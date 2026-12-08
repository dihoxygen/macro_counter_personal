import { toDayKey } from '../domain/days';
import type { CalorieGoal, EntryVersion, LogEntry, ProteinGoal, SavedFood } from './records';
import type {
  CalorieGoalRepository,
  EntryRepository,
  EntryVersionRepository,
  ProteinGoalRepository,
  SavedFoodRepository,
} from './repositories';

const FORMAT = 'macro-counter-export';
/** 2 from feature 008, which added calorieGoals (research R11). 3 from feature 009: entries and versions carry items. */
const FORMAT_VERSION = 3;

export interface ExportRecords {
  entries: LogEntry[];
  savedFoods: SavedFood[];
  proteinGoals: ProteinGoal[];
  calorieGoals: CalorieGoal[];
  entryVersions: EntryVersion[];
}

export interface ExportFile extends ExportRecords {
  format: typeof FORMAT;
  formatVersion: typeof FORMAT_VERSION;
  exportedAt: string;
}

/** Just the repositories of the signed-in account: nothing else can reach the file (threat S15). */
export interface ExportSources {
  entries: Pick<EntryRepository, 'listAll'>;
  savedFoods: Pick<SavedFoodRepository, 'listAll'>;
  goals: Pick<ProteinGoalRepository, 'listAll'>;
  calorieGoals: Pick<CalorieGoalRepository, 'listAll'>;
  entryVersions: Pick<EntryVersionRepository, 'listAll'>;
}

/** The whole document (FR-036). Values go in as stored, so nothing is rounded. */
export function buildExport(records: ExportRecords, exportedAt: Date): ExportFile {
  return {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    exportedAt: exportedAt.toISOString(),
    ...records,
  };
}

export async function readExport(sources: ExportSources, exportedAt: Date): Promise<ExportFile> {
  const [entries, savedFoods, proteinGoals, calorieGoals, entryVersions] = await Promise.all([
    sources.entries.listAll(),
    sources.savedFoods.listAll(),
    sources.goals.listAll(),
    sources.calorieGoals.listAll(),
    sources.entryVersions.listAll(),
  ]);
  return buildExport(
    { entries, savedFoods, proteinGoals, calorieGoals, entryVersions },
    exportedAt,
  );
}

export function exportFileName(date: Date): string {
  return `${FORMAT}-${toDayKey(date)}.json`;
}
