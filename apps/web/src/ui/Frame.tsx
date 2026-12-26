import { use, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { PROJECT } from '../data/seed';
import {
  Bot,
  ClipboardList,
  HistoryIcon,
  Inbox,
  LayoutDashboard,
  Search as SearchIcon,
  Truck,
  type Icon,
} from './icons';
import { DataSource, Profile, type DataSourceProps, type ProfileProps } from './Profile';
import { Search, type SearchProps } from './Search';
import { StillContext } from './still';
import { Toast } from './Toast';
import { Wordmark } from './Wordmark';

const NAV: { path: string; label: string; short?: string; icon: Icon; also?: string; phone: boolean }[] = [
  { path: '/overview', label: 'Overview', icon: LayoutDashboard, phone: true },
  { path: '/orders', label: 'Work orders', short: 'Orders', icon: ClipboardList, also: '/cases', phone: true },
  { path: '/review', label: 'Review', icon: Inbox, phone: true },
  { path: '/report', label: 'Deliveries', icon: Truck, phone: false },
  { path: '/history', label: 'History', icon: HistoryIcon, phone: true },
  { path: '/runs', label: 'AI runs', icon: Bot, phone: true },
];

const under = (at: string, path: string) => at === path || at.startsWith(`${path}/`);

export interface FrameProps {
  /** The page shown, such as "/orders/WO-1042", without the live prefix. */
  at: string;
  /** "/live" in a live workspace and "" in the demo. */
  base: string;
  orderCount: number | null;
  waiting: number;
  /** What kind of data this is. Always on the screen. */
  label: string;
  phoneLabel?: string;
  source: DataSourceProps;
  profile: ProfileProps;
  search: SearchProps['orders'];
  /** Said once after each step. `noticeOf` changes with every step, so the same words can repeat. */
  notice: string | null;
  noticeOf: unknown;
  children: ReactNode;
}

const Waiting = ({ n }: { n: number }) => (n > 0 ? <><em className="hot" aria-hidden="true">{n}</em><span className="sr-only">, {n} waiting</span></> : null);

/** The sidebar, top bar and phone tab bar around every page of the demo and the live workspace. */
export function Frame({ at, base, orderCount, waiting, label, phoneLabel = label, source, profile, search, notice, noticeOf, children }: FrameProps) {
  const still = use(StillContext);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (still) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      setSearching(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [still]);

  const current = ({ path, also }: (typeof NAV)[number]) => (under(at, path) || (also && under(at, also)) ? 'page' : undefined);

  return (
    <div className="app">
      {/* Hash routing owns the address after "#", so this moves focus itself. */}
      <button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>Skip to main content</button>
      <header className="side">
        <Wordmark />
        <div className="project"><b aria-hidden="true">{PROJECT.id}</b><span>{PROJECT.name}<small>Fictional project</small></span></div>
        <nav className="nav" aria-label="Main">
          {NAV.map((item) => (
            <Link key={item.path} to={base + item.path} aria-current={current(item)}>
              <item.icon />
              {item.label}
              {item.path === '/orders' && orderCount !== null && <em aria-hidden="true">{orderCount}</em>}
              {item.path === '/review' && <Waiting n={waiting} />}
            </Link>
          ))}
        </nav>
        <div className="side-foot">
          <DataSource {...source} />
          <Profile {...profile} />
        </div>
      </header>
      <div>
        <div className="top" role="region" aria-label="Search and data label">
          <button type="button" className="find" onClick={() => setSearching(true)}>
            <SearchIcon />
            <span>Search or pick a question</span>
            <kbd aria-hidden="true">Ctrl K</kbd>
          </button>
          <span className="label chip grey">{label}</span>
          <div className="top-me"><Profile {...profile} compact source={source} /></div>
        </div>
        <main className="page" id={still ? undefined : 'main'} tabIndex={-1}>
          <p className="phone-label">{phoneLabel}</p>
          {children}
        </main>
      </div>
      <nav className="tabbar" aria-label="Main">
        {NAV.filter((item) => item.phone).map((item) => (
          <Link key={item.path} to={base + item.path} aria-current={current(item)}>
            <item.icon />
            {item.short ?? item.label}
            {item.path === '/review' && <Waiting n={waiting} />}
          </Link>
        ))}
      </nav>
      <Toast text={notice} of={noticeOf} />
      {searching && <Search orders={search} base={base} onClose={() => setSearching(false)} />}
    </div>
  );
}
