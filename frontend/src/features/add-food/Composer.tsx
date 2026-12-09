import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useServices } from '../../app/services';
import { useKeyboardInset } from '../shell/useKeyboardInset';
import type { LogEntry } from '../../data/records';
import { reviewTotal, type ReviewState } from '../../domain/review';
import { reAddMeal } from '../../domain/mealEntry';
import { categoryForTime, MEAL_CATEGORIES, MEAL_LABELS } from '../../domain/meals';
import type { Macros, MealCategory } from '../../domain/types';
import type { Estimate } from '../../api/estimates';
import { DescribeInput } from './DescribeInput';
import { ManualEntryForm } from './ManualEntryForm';
import { PhotoInput } from './PhotoInput';
import { ReAddSheet } from './ReAddSheet';
import { RecentForMeal } from './RecentForMeal';
import { ReviewEstimate } from './ReviewEstimate';
import { useComposerMeal } from './useComposerMeal';
import { useEstimateFlow } from './useEstimateFlow';
import { usePhotoSelection } from './usePhotoSelection';

const NOTHING_PENDING = { proteinG: 0, kcal: 0 } as const;
const pendingOf = ({ proteinG, kcal }: Macros) => ({ proteinG, kcal });

/** How many recent foods sit on the meal's first screen, one tap each (Principle IV: re-log in 3 interactions). */
const SHORTCUTS = 3;
const RECENT_LISTED = 20;

type Step = 'meal' | 'method' | 'recent' | 'photo' | 'describe' | 'manual';

const BACK: Partial<Record<Step, Step>> = {
  method: 'meal',
  recent: 'method',
  photo: 'method',
  describe: 'method',
  manual: 'method',
};

const HOURS: Record<MealCategory, string> = {
  breakfast: '4–11 am',
  lunch: '11 am–4 pm',
  dinner: '4–10 pm',
  snacks: 'Any time',
};

export interface AddRequest {
  /** Rises each time the box is opened. */
  key: number;
  /** Start on this meal's ways to add, skipping the meal question. */
  meal: MealCategory | null;
}

export interface Logged {
  text: string;
  undo?: () => Promise<void>;
}

interface Props {
  /** Whether the add box shows. It stays mounted while closed, so an open estimate and drafts survive. */
  open: boolean;
  request: AddRequest;
  /** False while the box is closed or the app is in the background: the live camera is then turned off. */
  active: boolean;
  /** Changes whenever the app reloads its data (after logging, or on coming back to a tab). */
  refreshKey: number;
  onClose: () => void;
  /** Called after something was logged, with words for the confirmation. */
  onLogged: (logged: Logged) => void;
  /** Opens the full Recent foods screen. */
  onMoreRecent: () => void;
  /** The open estimate's protein and calories, shown as pending in the progress bars. */
  onPendingChange: (pending: Pick<Macros, 'proteinG' | 'kcal'>) => void;
}

/**
 * The add box (010, building on feature 004's one-estimate composer): pick the meal, then how to add it (recent
 * foods, photo, description or manual). One estimate flow, so at most one estimate is pending (FR-005).
 */
export function Composer({ open, request, active, refreshKey, onClose, onLogged, onMoreRecent, onPendingChange }: Props) {
  const services = useServices();
  const offline = services.aiBlockedReason === 'offline';
  const [aiAvailable, setAiAvailable] = useState(!offline);
  const [step, setStep] = useState<Step>('meal');
  const [handledKey, setHandledKey] = useState(request.key);
  const selection = usePhotoSelection();
  const [note, setNote] = useState('');
  const [describeDraft, setDescribeDraft] = useState('');
  const [manualKey, setManualKey] = useState(0);
  const [reAdd, setReAdd] = useState<LogEntry | null>(null);
  const [quickLogging, setQuickLogging] = useState(false);
  // Repeats the last lookup for Retry: the same text, or the same (already re-encoded) photo and note.
  const lastRequest = useRef<(signal: AbortSignal) => Promise<Estimate>>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const flow = useEstimateFlow(() => undefined);
  const composerMeal = useComposerMeal();
  const meal = composerMeal.selected;
  const mealLabel = MEAL_LABELS[meal];
  const { phase } = flow;
  // One thing in the card area at a time: an estimate loading or under review, or a re-add (FR-005).
  const estimating = phase.kind === 'loading' || phase.kind === 'review';
  const busy = estimating || reAdd !== null;
  const showsCard = busy || phase.kind === 'unrecognized' || phase.kind === 'error';

  // A new open starts on the meal question (or the given meal), unless an estimate or re-add is still open.
  if (request.key !== handledKey) {
    setHandledKey(request.key);
    if (!busy) {
      if (phase.kind !== 'input') flow.reset();
      if (request.meal) {
        composerMeal.pick(request.meal);
        setStep('method');
      } else {
        setStep('meal');
      }
    }
  }

  // AI lookup can be unavailable (not configured) or blocked (offline); manual entry always works (FR-010).
  useEffect(() => {
    if (offline) return;
    let isMounted = true;
    void services.getStatus().then((status) => {
      if (isMounted) setAiAvailable(status.aiAvailable);
    });
    return () => {
      isMounted = false;
    };
  }, [services, offline]);

  useEffect(() => {
    onPendingChange(phase.kind === 'review' ? pendingOf(reviewTotal(phase.state)) : NOTHING_PENDING);
  }, [phase, onPendingChange]);

  // Focus moves into the box when it opens, to the review card when one arrives, and back where it came from when
  // the box closes (research R7).
  useLayoutEffect(() => {
    if (open) {
      returnFocus.current ??= document.activeElement as HTMLElement | null;
      dialogRef.current?.focus();
    } else if (returnFocus.current) {
      returnFocus.current.focus();
      returnFocus.current = null;
    }
  }, [open]);

  useLayoutEffect(() => {
    if (phase.kind === 'review') {
      dialogRef.current?.querySelector<HTMLElement>('[aria-label="Review estimate"]')?.focus();
    }
  }, [phase.kind]);

  // The description field takes focus when its step opens, so typing can start at once.
  useEffect(() => {
    if (open && step === 'describe' && !busy) inputRef.current?.focus();
  }, [open, step, busy]);

  const go = (next: Step) => {
    flow.reset();
    setStep(next);
  };

  const lookUp = (makeRequest: (signal: AbortSignal) => Promise<Estimate>) => {
    lastRequest.current = makeRequest;
    void flow.run(makeRequest);
  };
  const estimateText = (text: string) => lookUp((signal) => services.estimateFromText(text, signal));
  const estimatePhoto = (jpeg: Blob, photoNote: string | undefined) =>
    lookUp((signal) => services.estimateFromPhoto(jpeg, photoNote, signal));
  const retry = () => {
    if (lastRequest.current) lookUp(lastRequest.current);
  };

  const finish = (logged: Logged) => {
    setStep('meal');
    onLogged(logged);
  };

  const confirm = async (state: ReviewState) => {
    await flow.confirm(state);
    if (step === 'photo') {
      selection.remove();
      setNote('');
    } else {
      setDescribeDraft('');
    }
    flow.reset();
    finish({ text: `Added to ${mealLabel}` });
  };

  /** One tap on a recent food logs a fresh copy to this meal, with Undo in the confirmation (Principle IV). */
  const quickLog = async (entry: LogEntry) => {
    setQuickLogging(true);
    try {
      const created = await services.log.confirmMeal(reAddMeal(entry, { mealCategory: meal }, services.now()));
      finish({ text: `Added ${created.name} to ${mealLabel}`, undo: () => services.entries.delete(created.id) });
    } finally {
      setQuickLogging(false);
    }
  };

  const reAdded = () => {
    setReAdd(null);
    finish({ text: `Added to ${mealLabel}` });
  };

  const manualSaved = () => {
    setManualKey((k) => k + 1); // a fresh, empty form next time
    finish({ text: `Added to ${mealLabel}` });
  };

  useKeyboardInset(open);

  // Escape closes the box from wherever focus is (it can fall to the page when a step's control unmounts), but not
  // from another dialog over it, such as signing in again.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[role="dialog"]') && !dialogRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const title = (() => {
    if (phase.kind === 'review') return 'Check the estimate';
    if (phase.kind === 'loading') return 'Estimating…';
    if (reAdd) return `Add to ${mealLabel}`;
    switch (step) {
      case 'meal':
        return 'Add to which meal?';
      case 'method':
        return `Add to ${mealLabel}`;
      case 'recent':
        return `Recent ${mealLabel.toLowerCase()}`;
      case 'photo':
        return selection.photo ? 'Anything Claude should know?' : 'Add a photo';
      case 'describe':
        return `Describe your ${mealLabel.toLowerCase()}`;
      case 'manual':
        return 'Enter manually';
    }
  })();
  const back = !busy && BACK[step];

  const recovery = (
    <div className="row">
      <button type="button" onClick={retry}>
        Retry
      </button>
      {step === 'photo' && (
        <button type="button" onClick={() => go('describe')}>
          Describe in text
        </button>
      )}
      <button type="button" onClick={() => go('manual')}>
        Enter manually
      </button>
    </div>
  );

  return (
    <div className="sheet-layer" hidden={!open}>
      <div className="sheet-scrim" onClick={onClose} />
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Add food"
        tabIndex={-1}
        className="sheet"
      >
        <header className="sheet-header">
          {back && (
            <button type="button" className="icon-button" aria-label="Back" onClick={() => go(back)}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
          )}
          <h2>{title}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div className="sheet-body stack" aria-label="Log food" role="region">
          {phase.kind === 'loading' && (
            <div className="row">
              <span role="status">Estimating…</span>
              <button type="button" onClick={flow.cancel}>
                Cancel
              </button>
            </div>
          )}
          {phase.kind === 'review' && (
            <ReviewEstimate
              now={services.now}
              meal={meal}
              initial={phase.state}
              onConfirm={confirm}
              onDiscard={flow.reset}
              onChange={(state) => onPendingChange(pendingOf(reviewTotal(state)))}
            />
          )}
          {phase.kind === 'unrecognized' && (
            <div className="warning stack">
              <span>
                {step === 'photo'
                  ? 'Couldn’t identify food in this photo.'
                  : 'Couldn’t identify food. Try describing it differently, or enter it manually.'}
              </span>
              {recovery}
            </div>
          )}
          {phase.kind === 'error' && (
            <div className="stack">
              <p role="alert" className="error">
                {phase.message}
              </p>
              {recovery}
            </div>
          )}
          {reAdd && (
            <ReAddSheet
              key={reAdd.id}
              meal={reAdd}
              mealCategory={meal}
              onLogged={reAdded}
              onCancel={() => setReAdd(null)}
            />
          )}

          {!busy && step === 'meal' && (
            <div className="choice-grid">
              {MEAL_CATEGORIES.map((category) => {
                const now = category === categoryForTime(services.now());
                return (
                  <button
                    key={category}
                    type="button"
                    className={category === meal ? 'choice suggested' : 'choice'}
                    onClick={() => {
                      composerMeal.pick(category);
                      go('method');
                    }}
                  >
                    <span className="choice-label">{MEAL_LABELS[category]}</span>
                    <span className="muted">{now ? `Now · ${HOURS[category]}` : HOURS[category]}</span>
                  </button>
                );
              })}
            </div>
          )}

          {!busy && step === 'method' && (
            <>
              <RecentForMeal
                meal={meal}
                limit={SHORTCUTS}
                label={`Recent ${mealLabel.toLowerCase()}`}
                refreshKey={refreshKey}
                variant="shortcuts"
                disabled={quickLogging}
                onPick={(entry) => void quickLog(entry)}
              />
              {!aiAvailable && (
                <p className="warning">
                  {offline
                    ? 'Sign in or reconnect to use AI lookup. You can still enter the food manually.'
                    : 'AI lookup is unavailable right now. You can still enter the food manually.'}
                </p>
              )}
              <div className="choice-grid">
                <Method label="Recent meals" onClick={() => go('recent')} icon={<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2" />} />
                <Method
                  label="Photo"
                  disabled={!aiAvailable}
                  onClick={() => go('photo')}
                  icon={<path d="M4 8h3l2-3h6l2 3h3v11H4zM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" />}
                />
                <Method
                  label="Description"
                  disabled={!aiAvailable}
                  onClick={() => go('describe')}
                  icon={<path d="M4 6h16M4 11h16M4 16h10" />}
                />
                <Method label="Manual" onClick={() => go('manual')} icon={<path d="M4 20l4-1 11-11-3-3L5 16z" />} />
              </div>
            </>
          )}

          {!showsCard && step === 'recent' && (
            <>
              <RecentForMeal
                meal={meal}
                limit={RECENT_LISTED}
                label={`Recent ${mealLabel.toLowerCase()}`}
                refreshKey={refreshKey}
                variant="list"
                onPick={(entry) => {
                  flow.reset();
                  setReAdd(entry);
                }}
              />
              <button type="button" className="link-like" onClick={onMoreRecent}>
                All recent foods
              </button>
            </>
          )}

          {/* Kept mounted while hidden, so a chosen photo or half-typed text survives a step back (FR-011). */}
          <div hidden={showsCard || step !== 'photo'}>
            <PhotoInput
              selection={selection}
              note={note}
              onNoteChange={setNote}
              onSend={estimatePhoto}
              disabled={busy}
              active={active && open && step === 'photo'}
            />
          </div>
          <div hidden={showsCard || step !== 'describe'}>
            <DescribeInput
              value={describeDraft}
              onChange={setDescribeDraft}
              onSend={estimateText}
              disabled={busy}
              inputRef={inputRef}
            />
          </div>
          <div hidden={busy || step !== 'manual'}>
            <ManualEntryForm key={manualKey} onSaved={manualSaved} meal={meal} />
          </div>
        </div>
      </section>
    </div>
  );
}

function Method({
  label,
  icon,
  disabled = false,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="choice method" disabled={disabled} onClick={onClick}>
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {icon}
      </svg>
      <span className="choice-label">{label}</span>
    </button>
  );
}
