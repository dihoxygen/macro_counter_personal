import type { ReactNode } from 'react';

export type Tab = 'today' | 'log' | 'trends' | 'more';

interface Props {
  current: Tab;
  onSelect: (tab: Tab) => void;
  onAdd: () => void;
  /** While the add box is open, the tab bar is behind it and out of reach (it is modal). */
  inert?: boolean;
}

const icon = (path: ReactNode) => (
  <svg
    aria-hidden="true"
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {path}
  </svg>
);

const TABS: { tab: Tab; label: string; icon: ReactNode }[] = [
  {
    tab: 'today',
    label: 'Today',
    icon: icon(
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="4" />
      </>,
    ),
  },
  { tab: 'log', label: 'Log', icon: icon(<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />) },
  { tab: 'trends', label: 'Trends', icon: icon(<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />) },
  {
    tab: 'more',
    label: 'More',
    icon: icon(
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
      </>,
    ),
  },
];

/**
 * The app's main navigation (010): a bar along the bottom on phones, a sidebar from 960 px. The + in the middle opens
 * the add box; on a desktop it leads the sidebar as an Add food button.
 */
export function TabBar({ current, onSelect, onAdd, inert = false }: Props) {
  const button = ({ tab, label, icon: glyph }: (typeof TABS)[number]) => (
    <button
      key={tab}
      type="button"
      className="tab"
      aria-current={current === tab ? 'page' : undefined}
      onClick={() => onSelect(tab)}
    >
      {glyph}
      <span>{label}</span>
    </button>
  );

  return (
    <nav aria-label="Main" className="tabbar" inert={inert}>
      {TABS.slice(0, 2).map(button)}
      <button type="button" className="tab-add" aria-label="Add food" onClick={onAdd}>
        <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span className="tab-add-text">Add food</span>
      </button>
      {TABS.slice(2).map(button)}
    </nav>
  );
}
