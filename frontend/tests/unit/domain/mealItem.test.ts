import { describe, expect, it } from 'vitest';
import { EntryVersionSchema, LogEntrySchema } from '../../../src/data/records';
import { MealItemSchema } from '../../../src/domain/types';
import { item } from '../../../src/test/meals';

// Feature 009 T010: the device's own record schemas for a meal (data-model.md "MealItem", "LogEntry v2").

const meal = (items: unknown[]) => ({
  id: 'e1',
  versionId: 'v1',
  createdAt: '2026-11-04T08:00:00.000Z',
  updatedAt: '2026-11-04T08:00:00.000Z',
  schemaVersion: 2,
  dayKey: '2026-11-04',
  loggedAt: '2026-11-04T08:00:00.000Z',
  name: 'Lunch',
  mealCategory: 'lunch',
  items,
});

describe('MealItemSchema', () => {
  it('accepts a food with every field', () => {
    expect(MealItemSchema.safeParse(item('Chips', { kcal: 150 })).success).toBe(true);
  });

  it('rejects an extra key, such as an id', () => {
    expect(MealItemSchema.safeParse({ ...item('Chips'), id: 'x' }).success).toBe(false);
  });

  it.each(['name', 'quantity', 'macros', 'source', 'savedFoodId'])('rejects a food without %s', (key) => {
    const food: Record<string, unknown> = { ...item('Chips') };
    delete food[key];
    expect(MealItemSchema.safeParse(food).success).toBe(false);
  });

  it('rejects a blank name', () => {
    expect(MealItemSchema.safeParse(item('   ')).success).toBe(false);
  });
});

describe('LogEntrySchema v2', () => {
  it.each([1, 2, 30])('accepts %i foods', (count) => {
    expect(LogEntrySchema.safeParse(meal(Array.from({ length: count }, (_, i) => item(`Food ${i}`)))).success).toBe(true);
  });

  it.each([0, 31])('rejects %i foods', (count) => {
    expect(LogEntrySchema.safeParse(meal(Array.from({ length: count }, (_, i) => item(`Food ${i}`)))).success).toBe(false);
  });

  it('rejects a food with an extra key', () => {
    expect(LogEntrySchema.safeParse(meal([{ ...item('Chips'), extra: 1 }])).success).toBe(false);
  });

  it('drops the single-food fields of the old shape, so an entry is read from its items only', () => {
    const parsed = LogEntrySchema.parse({ ...meal([item('Chips')]), quantity: { amount: 1, unit: 'g' } });
    expect(parsed).not.toHaveProperty('quantity');
  });

  it('applies to versions too', () => {
    const version = { ...meal([]), entryId: 'e1', changeType: 'edit', replacedAt: '2026-11-04T09:00:00.000Z' };
    expect(EntryVersionSchema.safeParse(version).success).toBe(false);
    expect(EntryVersionSchema.safeParse({ ...version, items: [item('Chips')] }).success).toBe(true);
  });
});
