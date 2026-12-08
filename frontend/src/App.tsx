import { useState } from 'react';
import { PinnedCalorieBar } from './features/calories/PinnedCalorieBar';
import { AccountMenu } from './auth/AccountMenu';
import { GoalSettings } from './features/goal/GoalSettings';
import { DayView } from './features/history/DayView';
import { RecentFoods } from './features/recent/RecentFoods';
import { TodayScreen } from './features/today/TodayScreen';
import { TrendsView } from './features/trends/TrendsView';

export type View = 'today' | 'recent' | 'history' | 'trends' | 'goal' | 'account';

const titles: Record<Exclude<View, 'today'>, string> = {
  recent: 'Recent foods',
  history: 'Previous days',
  trends: 'Trends',
  goal: 'Goals',
  account: 'Account',
};

// Plain state-based view switching; no router library (Principle V).
export default function App() {
  const [view, setView] = useState<View>('today');
  const [pendingKcal, setPendingKcal] = useState(0);
  const goToday = () => setView('today');

  return (
    <main className="app">
      {/* Feature 008: above every screen, mounted once so it never flickers between views (research R5). */}
      <PinnedCalorieBar pendingKcal={pendingKcal} />
      {/* Today stays mounted while another view shows, so an open estimate and drafts survive (FR-006). */}
      <div hidden={view !== 'today'}>
        <TodayScreen active={view === 'today'} onNavigate={setView} onPendingKcalChange={setPendingKcal} />
      </div>
      {view !== 'today' && (
        <section>
          <ScreenHeader title={titles[view]} onBack={goToday} />
          {view === 'history' && <DayView />}
          {view === 'trends' && <TrendsView />}
          {view === 'recent' && <RecentFoods onLogged={goToday} />}
          {view === 'goal' && <GoalSettings onSaved={goToday} />}
          {view === 'account' && <AccountMenu />}
        </section>
      )}
    </main>
  );
}

export function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="screen-header">
      <button type="button" onClick={onBack}>
        ← Back
      </button>
      <h1>{title}</h1>
    </header>
  );
}
