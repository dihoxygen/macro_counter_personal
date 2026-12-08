import { useState, type FormEvent } from 'react';
import { useServices } from '../../app/services';
import {
  addManualFood,
  defaultMealName,
  editManualFood,
  emptyManualMeal,
  removeManualFood,
  toManualMealEntry,
  TOO_MANY_FOODS,
  type ManualFood,
  type ManualMeal,
} from '../../domain/mealEntry';
import { categoryForTime } from '../../domain/meals';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import { isImplausiblyLarge } from '../../domain/nutrition/plausibility';
import { sumMacros } from '../../domain/nutrition/totals';
import { MAX_MEAL_ITEMS, type MealCategory, type Unit } from '../../domain/types';
import {
  entryFieldLabels,
  parseEntryForm,
  type EntryFormErrors,
  type EntryNumberField,
} from '../shared/entryForm';
import { FieldError, LargeValuesConfirm, NumberInput } from '../shared/FormBits';
import { MealCategoryField } from '../shared/MealCategoryField';

const EMPTY_VALUES: Record<EntryNumberField, string> = {
  amount: '',
  kcal: '',
  proteinG: '',
  carbsG: '',
  fatG: '',
};

/** What to do with the food in the fields once its large values are confirmed. */
type Pending = { food: ManualFood; then: 'add' | 'save' };

/**
 * Enter calories and macros without the AI (FR-008). Several foods can be listed and saved as one meal (feature 009,
 * contracts §2); a single food saves exactly as it always did.
 */
export function ManualEntryForm({
  onSaved,
  meal: composerMeal,
}: {
  onSaved: () => void;
  /** The composer's selection (009 §10). The form's Meal follows it until set by hand. */
  meal?: MealCategory;
}) {
  const services = useServices();
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<Unit>('g');
  const [values, setValues] = useState(EMPTY_VALUES);
  const [errors, setErrors] = useState<EntryFormErrors>({});
  const [listError, setListError] = useState<string | undefined>();
  const [pending, setPending] = useState<Pending | null>(null);
  const [pickedMeal, setMeal] = useState<MealCategory | null>(null);
  const meal = pickedMeal ?? composerMeal ?? categoryForTime(services.now());
  const [foods, setFoods] = useState<ManualMeal>(emptyManualMeal);
  /** The listed food being edited in the fields, which goes back to its place in the list. */
  const [editing, setEditing] = useState<number | null>(null);
  /** Undefined until the user types a name: the meal is then named after its foods (research R5). */
  const [mealName, setMealName] = useState<string | undefined>();

  const fieldsEmpty = name.trim() === '' && Object.values(values).every((v) => v.trim() === '');

  const clearFields = () => {
    setName('');
    setValues(EMPTY_VALUES);
    setErrors({});
    setEditing(null);
  };

  /** The food in the fields put in the list, or null (with the reason shown) if it cannot be. */
  const listed = (food: ManualFood): ManualMeal | null => {
    // The fields are already valid, so the only refusal left is a 31st food (contracts §2).
    if (editing === null && foods.foods.length >= MAX_MEAL_ITEMS) {
      setListError(TOO_MANY_FOODS);
      return null;
    }
    return editing === null ? addManualFood(foods, food) : editManualFood(foods, editing, food);
  };

  const add = (food: ManualFood) => {
    const next = listed(food);
    if (!next) return;
    setFoods(next);
    setListError(undefined);
    clearFields();
  };

  const save = async (all: ManualMeal) => {
    await services.log.confirmMeal(
      toManualMealEntry(all, { mealCategory: meal, now: services.now(), name: mealName }),
    );
    onSaved();
  };

  const finish = async (pendingFood: Pending) => {
    setPending(null);
    if (pendingFood.then === 'add') return add(pendingFood.food);
    const all = listed(pendingFood.food);
    if (all) await save(all);
  };

  /** Parses the fields; null if they are not valid, with the errors shown. */
  const parsedFood = (): ManualFood | null => {
    const parsed = parseEntryForm(name, unit, values);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return null;
    }
    setErrors({});
    return { name: parsed.name, quantity: parsed.quantity, macros: parsed.macros };
  };

  const check = (food: ManualFood, then: Pending['then']) => {
    if (isImplausiblyLarge(food.quantity, food.macros)) {
      setPending({ food, then });
      return;
    }
    void finish({ food, then });
  };

  const addAnother = () => {
    const food = parsedFood();
    if (food) check(food, 'add');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (fieldsEmpty && foods.foods.length > 0 && editing === null) {
      await save(foods);
      return;
    }
    const food = parsedFood();
    if (food) check(food, 'save');
  };

  const editFood = (index: number) => {
    const food = foods.foods[index]!;
    setName(food.name);
    setUnit(food.quantity.unit);
    setValues({
      amount: String(food.quantity.amount),
      kcal: String(food.macros.kcal),
      proteinG: String(food.macros.proteinG),
      carbsG: String(food.macros.carbsG),
      fatG: String(food.macros.fatG),
    });
    setErrors({});
    setEditing(index);
  };

  const removeFood = (index: number) => {
    setFoods(removeManualFood(foods, index));
    setListError(undefined);
    if (editing === index) clearFields();
    else if (editing !== null && editing > index) setEditing(editing - 1);
  };

  const set = (key: EntryNumberField) => (value: string) =>
    setValues((s) => ({ ...s, [key]: value }));

  return (
    <form className="stack" onSubmit={submit} noValidate>
      {foods.foods.length > 0 && (
        <ul aria-label="Foods in this meal" className="entry-list">
          {foods.foods.map((food, index) => (
            <li key={index} className="row">
              <span className="entry-name">{food.name}</span>
              <span className="muted">
                {food.quantity.amount} {food.quantity.unit} · {formatKcal(food.macros.kcal)} ·{' '}
                {formatGrams(food.macros.proteinG)} protein
              </span>
              <button
                type="button"
                onClick={() => editFood(index)}
                aria-label={`Edit ${food.name}`}
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => removeFood(index)}
                aria-label={`Remove ${food.name}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {foods.foods.length >= 2 && (
        <>
          <label>
            Meal name
            <input
              value={mealName ?? defaultMealName(foods.foods)}
              maxLength={120}
              autoComplete="off"
              onChange={(e) => setMealName(e.target.value)}
            />
          </label>
          <div role="group" aria-label="Meal total" className="muted">
            Total: {formatKcal(sumMacros(foods.foods.map((f) => f.macros)).kcal)} ·{' '}
            {formatGrams(sumMacros(foods.foods.map((f) => f.macros)).proteinG)} protein
          </div>
        </>
      )}

      <label>
        Food name
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </label>
      <FieldError message={errors.name} />
      <MealCategoryField value={meal} onChange={setMeal} />

      <div className="field-grid">
        <div>
          <NumberInput label="Amount" value={values.amount} onChange={set('amount')} />
          <FieldError message={errors.amount} />
        </div>
        <label>
          Unit
          <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
            <option value="g">g</option>
            <option value="ml">ml</option>
            <option value="serving">serving</option>
          </select>
        </label>
        {(Object.keys(entryFieldLabels) as (keyof typeof entryFieldLabels)[]).map((key) => (
          <div key={key}>
            <NumberInput label={entryFieldLabels[key]} value={values[key]} onChange={set(key)} />
            <FieldError message={errors[key]} />
          </div>
        ))}
      </div>
      <FieldError message={listError} />

      {pending ? (
        <LargeValuesConfirm onSave={() => void finish(pending)} onBack={() => setPending(null)} />
      ) : (
        <div className="row">
          <button type="button" onClick={addAnother}>
            {editing === null ? 'Add another food' : 'Update food'}
          </button>
          <button type="submit" className="primary">
            Save
          </button>
        </div>
      )}
    </form>
  );
}
