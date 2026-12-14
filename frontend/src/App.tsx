import { useCallback, useState } from 'react';
import { AccountMenu } from './auth/AccountMenu';
import { Composer, type AddRequest, type Logged } from './features/add-food/Composer';
import { GoalSettings } from './features/goal/GoalSettings';
import { LogView } from './features/log/LogView';
import { RecentFoods } from './features/recent/RecentFoods';
import { HeaderProgress } from './features/shell/HeaderProgress';
import { TabBar, type Tab } from './features/shell/TabBar';
import { Toast, type ToastMessage } from './features/shell/Toast';
import { SyncStatus } from './features/sync/SyncStatus';
import { TodayScreen } from './features/today/TodayScreen';
import { TrendsView } from './features/trends/TrendsView';
import { WeighInList } from './features/weight/WeighInList';
import { useServices } from './app/services';
import type { MealCategory } from './domain/types';

export type View = Tab | 'goal' | 'recent' | 'account' | 'weighIns';

const TITLES: Record<View, string> = {
  today: 'Today',
  log: 'Log',
  trends: 'Trends',
  more: 'More',
  goal: 'Goals',
  recent: 'Recent foods',
  account: 'Account',
  weighIns: 'Weigh-ins',
};

/** Screens reached from More, which keeps their tab lit. */
const UNDER_MORE: readonly View[] = ['goal', 'recent', 'account'];

/** Screens reached from Trends, which keeps its tab lit; Back returns to Trends (feature 011). */
const UNDER_TRENDS: readonly View[] = ['weighIns'];

/**
 * The app frame (010): a fixed header with today's calorie and protein bars, one scrolling screen, and the tab bar.
 * Adding food lives behind the tab bar's +. Plain state-based view switching; no router library (Principle V).
 */
export default function App() {
  const { now } = useServices();
  const [view, setView] = useState<View>('today');
  /** Where Back goes from a screen opened from More or from a goal prompt. */
  const [backTo, setBackTo] = useState<View>('more');
  const [refreshKey, setRefreshKey] = useState(0);
  const [adding, setAdding] = useState(false);
  const [request, setRequest] = useState<AddRequest>({ key: 0, meal: null });
  const [pending, setPending] = useState({ proteinG: 0, kcal: 0 });
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const show = (next: View) => {
    if (UNDER_MORE.includes(next)) setBackTo(UNDER_MORE.includes(view) ? backTo : view);
    setView(next);
    // Other screens can change entries and goals: the tabs read them again when shown.
    setRefreshKey((k) => k + 1);
  };

  const openAdd = (meal: MealCategory | null = null) => {
    setToast(null);
    setRequest((r) => ({ key: r.key + 1, meal }));
    setAdding(true);
  };

  const logged = ({ text, undo }: Logged) => {
    setAdding(false);
    setRefreshKey((k) => k + 1);
    setToast((t) => ({ id: (t?.id ?? 0) + 1, text, undo }));
    if (!undo) setView('log');
  };

  const tab: Tab = UNDER_MORE.includes(view)
    ? 'more'
    : UNDER_TRENDS.includes(view)
      ? 'trends'
      : (view as Tab);
  const sub = UNDER_MORE.includes(view) || UNDER_TRENDS.includes(view);

  return (
    <div className="app">
      {/* The add box is modal: the page behind it is inert while it is open, so focus stays in the box. */}
      <TabBar current={tab} onSelect={show} onAdd={() => openAdd()} inert={adding} />
      <div className="app-main" inert={adding}>
        <header className="app-header">
          <div className="app-title-row">
            {sub && (
              <button
                type="button"
                className="back-button"
                onClick={() => show(UNDER_TRENDS.includes(view) ? 'trends' : backTo)}
              >
                ← Back
              </button>
            )}
            <h1>{TITLES[view]}</h1>
            {!sub && <span className="muted app-date">{formatToday(now())}</span>}
            <SyncStatus />
          </div>
          <HeaderProgress pendingKcal={pending.kcal} pendingG={pending.proteinG} onSetGoal={() => show('goal')} />
        </header>
        <main className="app-content">
          {/* Today and Log stay mounted while another screen shows, so an open editor survives a visit (FR-006). */}
          <div hidden={view !== 'today'}>
            <TodayScreen refreshKey={refreshKey} onAdd={openAdd} onAddedAgain={logged} />
          </div>
          <div hidden={view !== 'log'}>
            <LogView refreshKey={refreshKey} onAdd={openAdd} onAddedAgain={logged} />
          </div>
          {view === 'trends' && <TrendsView onOpenWeighIns={() => show('weighIns')} />}
          {view === 'weighIns' && <WeighInList onBack={() => show('trends')} />}
          {view === 'more' && <MoreMenu onOpen={show} />}
          {view === 'recent' && <RecentFoods onLogged={() => show('log')} />}
          {view === 'goal' && <GoalSettings onSaved={() => show(backTo)} />}
          {view === 'account' && <AccountMenu />}
        </main>
      </div>
      <Toast message={toast} onDone={clearToast} />
      <Composer
        open={adding}
        request={request}
        active={adding}
        refreshKey={refreshKey}
        onClose={() => setAdding(false)}
        onLogged={logged}
        onMoreRecent={() => {
          setAdding(false);
          show('recent');
        }}
        onPendingChange={setPending}
      />
    </div>
  );
}

function MoreMenu({ onOpen }: { onOpen: (view: View) => void }) {
  const items: { view: View; label: string; hint: string }[] = [
    { view: 'goal', label: 'Goals', hint: 'Daily calorie and protein goals' },
    { view: 'recent', label: 'Recent foods', hint: 'Everything you logged lately' },
    { view: 'account', label: 'Account', hint: 'Password, devices, export, sign out' },
  ];
  return (
    <ul className="option-list more-menu" aria-label="More">
      {items.map((item) => (
        <li key={item.view}>
          <button type="button" aria-label={item.label} onClick={() => onOpen(item.view)}>
            <span className="recent-text">
              <span className="entry-name">{item.label}</span>
              <span className="muted">{item.hint}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function formatToday(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
