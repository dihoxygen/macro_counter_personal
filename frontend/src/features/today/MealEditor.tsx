import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useServices } from '../../app/services';
import type { LogEntry } from '../../data/records';
import {
  acceptMealItem,
  addMealItem,
  canSaveMeal,
  editMealItem,
  mealItemsOf,
  removeMealItem,
  setMealEditName,
  startMealEdit,
  TOO_MANY_FOODS,
  type ManualFood,
  type MealEdit,
  type MealEditItem,
  type MealItemPatch,
} from '../../domain/mealEntry';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import { sumMacros } from '../../domain/nutrition/totals';
import { MAX_MEAL_ITEMS, type Macros, type Unit } from '../../domain/types';
import {
  entryFieldLabels,
  parseEntryForm,
  toInputValue,
  type EntryFormErrors,
  type EntryNumberField,
} from '../shared/entryForm';
import { FieldError, NumberInput } from '../shared/FormBits';
import { MealCategoryField } from '../shared/MealCategoryField';
import { NUMBER_ERROR, parseNonNegative } from '../shared/numberField';
import { EntryHistory } from './EntryHistory';

interface Props {
  entry: LogEntry;
  onClose: () => void;
  onChanged: () => void;
  /** Opens with the add-food row showing (a food being added to a one-food entry). */
  startAdding?: boolean;
}

const WARNINGS = {
  calorie_macro_mismatch: 'Calories don’t match the protein, carbs and fat. Check the values.',
  large_portion: 'This is an unusually large portion. Check the amount.',
} as const;

/**
 * A logged meal (feature 009, contracts §4): its name, its Meal, and its foods, each editable and removable, with
 * an inline row to add one and a live total. Nothing is saved until Save.
 */
export function MealEditor({ entry, onClose, onChanged, startAdding = false }: Props) {
  const services = useServices();
  const [edit, setEdit] = useState<MealEdit>(() => startMealEdit(entry));
  const [meal, setMeal] = useState(entry.mealCategory);
  const [nameError, setNameError] = useState<string | undefined>();
  const [adding, setAdding] = useState(startAdding);
  const [addError, setAddError] = useState<string | undefined>();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [lastFoodRemoved, setLastFoodRemoved] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);

  // The question replaces the Save row at the bottom of the editor, which can be out of sight on a phone: bring it
  // into view and focus Keep, the safe choice, so the tap on Remove visibly does something (owner feedback, V3).
  useEffect(() => {
    if (!lastFoodRemoved) return;
    keepRef.current?.scrollIntoView?.({ block: 'center' });
    keepRef.current?.focus();
  }, [lastFoodRemoved]);
  const [showingHistory, setShowingHistory] = useState(false);
  const total = sumMacros(edit.items.map((item) => item.macros));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (edit.name.trim() === '') {
      setNameError('Enter a name.');
      return;
    }
    if (!canSaveMeal(edit)) return;
    await services.entries.update(entry.id, {
      name: edit.name.trim(),
      items: mealItemsOf(edit),
      ...(meal !== null && { mealCategory: meal }),
    });
    onChanged();
  };

  const remove = async () => {
    await services.entries.delete(entry.id);
    onChanged();
  };

  const removeFood = (index: number) => {
    const next = removeMealItem(edit, index);
    // The last food is never removed on its own: deleting it means deleting the entry, which is asked first.
    if (next === 'would-empty') setLastFoodRemoved(true);
    else setEdit(next);
  };

  const add = (food: ManualFood) => {
    if (edit.items.length >= MAX_MEAL_ITEMS) {
      setAddError(TOO_MANY_FOODS);
      return;
    }
    setEdit(addMealItem(edit, food));
    setAddError(undefined);
    setAdding(false);
  };

  if (showingHistory) {
    return (
      <EntryHistory entry={entry} onClose={() => setShowingHistory(false)} onRestored={onChanged} />
    );
  }

  return (
    <form className="card stack" onSubmit={submit} noValidate aria-label={`Edit ${entry.name}`}>
      <label>
        Meal name
        <input
          value={edit.name}
          onChange={(e) => {
            setEdit(setMealEditName(edit, e.target.value));
            setNameError(undefined);
          }}
          maxLength={120}
        />
      </label>
      <FieldError message={nameError} />
      <MealCategoryField value={meal} onChange={setMeal} />
      <ul aria-label="Foods in this meal" className="entry-list stack">
        {edit.items.map((item, index) => (
          <FoodRow
            key={index}
            item={item}
            onEdit={(patch) => setEdit(editMealItem(edit, index, patch))}
            onAccept={() => setEdit(acceptMealItem(edit, index))}
            onRemove={() => removeFood(index)}
          />
        ))}
      </ul>
      {adding ? (
        <AddFoodRow onAdd={add} onCancel={() => setAdding(false)} />
      ) : (
        <div className="row">
          <button type="button" onClick={() => setAdding(true)} data-testid="meal-add-food">
            Add food
          </button>
        </div>
      )}
      <FieldError message={addError} />
      <div role="group" aria-label="Meal total">
        <strong>Total</strong> {formatKcal(total.kcal)} · {formatGrams(total.proteinG)} protein ·{' '}
        {formatGrams(total.carbsG)} carbs · {formatGrams(total.fatG)} fat
      </div>

      {lastFoodRemoved ? (
        <div className="warning stack" data-testid="meal-delete-confirm">
          <span>Delete this whole entry?</span>
          <div className="row">
            <button type="button" className="primary" onClick={() => void remove()}>
              Delete entry
            </button>
            <button type="button" ref={keepRef} onClick={() => setLastFoodRemoved(false)}>
              Keep
            </button>
          </div>
        </div>
      ) : confirmingDelete ? (
        <div className="warning stack">
          <span>Delete this entry? Its values will be removed from that day’s totals.</span>
          <div className="row">
            <button type="button" className="primary" onClick={() => void remove()}>
              Yes, delete
            </button>
            <button type="button" onClick={() => setConfirmingDelete(false)}>
              Keep
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button type="submit" className="primary" disabled={!canSaveMeal(edit)}>
            Save
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" onClick={() => setConfirmingDelete(true)}>
            Delete
          </button>
          <button type="button" onClick={() => setShowingHistory(true)}>
            History
          </button>
        </div>
      )}
    </form>
  );
}

function FoodRow({
  item,
  onEdit,
  onAccept,
  onRemove,
}: {
  item: MealEditItem;
  onEdit: (patch: MealItemPatch) => void;
  onAccept: () => void;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <li>
      <div role="group" aria-label={item.name} className="stack">
        {editing ? (
          <FoodFields
            item={item}
            onDone={(patch) => {
              onEdit(patch);
              setEditing(false);
            }}
          />
        ) : (
          <div className="row">
            <span className="entry-name">{item.name}</span>
            <span className="muted">
              {toInputValue(item.quantity.amount)} {item.quantity.unit} ·{' '}
              {formatKcal(item.macros.kcal)} · {formatGrams(item.macros.proteinG)} protein
            </span>
            <button type="button" onClick={() => setEditing(true)} aria-label={`Edit ${item.name}`}>
              Edit
            </button>
            <button type="button" onClick={onRemove} aria-label={`Remove ${item.name}`}>
              Remove
            </button>
          </div>
        )}
        {item.flags.length > 0 && (
          <div className="warning stack">
            {item.flags.map((flag) => (
              <span key={flag}>{WARNINGS[flag]}</span>
            ))}
            {item.accepted ? (
              <span className="muted">You accepted these values.</span>
            ) : (
              <div className="row">
                <button type="button" onClick={onAccept}>
                  Yes, these values are right
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

type Draft = Record<EntryNumberField, string>;

const draftOf = (amount: number, macros: Macros): Draft => ({
  amount: toInputValue(amount),
  kcal: toInputValue(macros.kcal),
  proteinG: toInputValue(macros.proteinG),
  carbsG: toInputValue(macros.carbsG),
  fatG: toInputValue(macros.fatG),
});

/** One food's fields. A new amount scales the macros shown until the user types macros of their own. */
function FoodFields({
  item,
  onDone,
}: {
  item: MealEditItem;
  onDone: (patch: MealItemPatch) => void;
}) {
  const [name, setName] = useState(item.name);
  const [draft, setDraft] = useState<Draft>(() => draftOf(item.quantity.amount, item.macros));
  const [macrosTouched, setMacrosTouched] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const changeAmount = (raw: string) => {
    const amount = parseNonNegative(raw);
    if (macrosTouched || amount === null || item.quantity.amount === 0) {
      setDraft((d) => ({ ...d, amount: raw }));
      return;
    }
    const factor = amount / item.quantity.amount;
    const scaled = {
      kcal: item.macros.kcal * factor,
      proteinG: item.macros.proteinG * factor,
      carbsG: item.macros.carbsG * factor,
      fatG: item.macros.fatG * factor,
    };
    setDraft({ ...draftOf(amount, scaled), amount: raw });
  };

  const done = () => {
    const values = Object.fromEntries(
      Object.entries(draft).map(([key, raw]) => [key, parseNonNegative(raw)]),
    ) as Record<EntryNumberField, number | null>;
    if (Object.values(values).some((v) => v === null)) {
      setError(NUMBER_ERROR);
      return;
    }
    if (name.trim() === '') {
      setError('Name is required.');
      return;
    }
    const amountChanged = values.amount !== item.quantity.amount;
    onDone({
      name,
      ...(amountChanged && { amount: values.amount! }),
      // Untouched macros are scaled at full precision by the domain, not from the rounded fields.
      ...(macrosTouched && {
        macros: {
          kcal: values.kcal!,
          proteinG: values.proteinG!,
          carbsG: values.carbsG!,
          fatG: values.fatG!,
        },
      }),
    });
  };

  const macro = (key: Exclude<EntryNumberField, 'amount'>) => (
    <NumberInput
      key={key}
      label={entryFieldLabels[key]}
      value={draft[key]}
      onChange={(raw) => {
        setMacrosTouched(true);
        setDraft((d) => ({ ...d, [key]: raw }));
      }}
    />
  );

  return (
    <div className="stack">
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      </label>
      <div className="field-grid">
        <NumberInput
          label={`Amount (${item.quantity.unit})`}
          value={draft.amount}
          onChange={changeAmount}
        />
        {(Object.keys(entryFieldLabels) as Exclude<EntryNumberField, 'amount'>[]).map(macro)}
      </div>
      <FieldError message={error} />
      <div className="row">
        <button type="button" onClick={done}>
          Done
        </button>
      </div>
    </div>
  );
}

/** Add a food to the meal by hand (FR-008). Describing one by AI into a logged meal is out of scope. */
function AddFoodRow({
  onAdd,
  onCancel,
}: {
  onAdd: (food: ManualFood) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<Unit>('g');
  const [values, setValues] = useState<Draft>({
    amount: '',
    kcal: '',
    proteinG: '',
    carbsG: '',
    fatG: '',
  });
  const [errors, setErrors] = useState<EntryFormErrors>({});
  const set = (key: EntryNumberField) => (value: string) =>
    setValues((s) => ({ ...s, [key]: value }));

  const add = () => {
    const parsed = parseEntryForm(name, unit, values);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    onAdd({ name: parsed.name, quantity: parsed.quantity, macros: parsed.macros });
  };

  return (
    <div role="group" aria-label="New food" className="card stack">
      <label>
        Food name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      </label>
      <FieldError message={errors.name} />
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
      <div className="row">
        <button type="button" onClick={add}>
          Add
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
