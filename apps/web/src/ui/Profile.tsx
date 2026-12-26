import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Check, ChevronsUpDown, Database, RotateCcw, type Icon } from './icons';

export interface Person {
  id: string;
  name: string;
  role: string;
}

export interface MenuAction {
  label: string;
  run: () => void;
}

export interface DataSourceProps {
  live: boolean;
  name: string;
  /** Goes to, starts or stops the live server. */
  action: { label: string; run?: () => void; to?: string };
}

export interface ProfileProps {
  people: Person[];
  current: Person;
  onSwitch: (id: string) => void;
  busy?: boolean;
  action: MenuAction & { icon?: Icon };
}

export const Avatar = ({ person }: { person: Pick<Person, 'name' | 'role'> }) => (
  <i className={`avatar ${person.role}`} aria-hidden="true">{person.name.charAt(0)}</i>
);

/** Where the records come from, and the way to the other source. */
export function DataSource({ live, name, action: { label, run, to } }: DataSourceProps) {
  const inside = <><i />{name}<span>{label}</span></>;
  const className = live ? 'data-source live' : 'data-source';
  return to ? <Link className={className} to={to}>{inside}</Link> : <button type="button" className={className} onClick={run}>{inside}</button>;
}

/** Who you are acting as. Opens a menu to switch person and to reset. */
export function Profile({ people, current, onSwitch, busy = false, action, compact = false, source }: ProfileProps & {
  compact?: boolean;
  /** On phones the menu also holds the data source, because there is no sidebar. */
  source?: DataSourceProps;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div
      ref={box}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={compact ? undefined : 'me'}
        aria-expanded={open}
        aria-label={compact ? `${current.name}, ${current.role}. Switch person` : undefined}
        onClick={() => setOpen(!open)}
      >
        <Avatar person={current} />
        {!compact && <><span>{current.name}<small>{current.role}</small></span><span className="sr-only">. Switch person</span><ChevronsUpDown /></>}
      </button>
      {open && (
        <div className="menu" role="group" aria-label="Profile menu">
          <p>Acting as (simulated)</p>
          {people.map((person) => (
            <button
              key={person.id}
              type="button"
              disabled={busy}
              aria-pressed={person.id === current.id}
              onClick={() => {
                close();
                if (person.id !== current.id) onSwitch(person.id);
              }}
            >
              <Avatar person={person} />
              <span>{person.name}<small>{person.role}</small></span>
              {person.id === current.id && <Check />}
            </button>
          ))}
          {source && (
            source.action.to
              ? <Link to={source.action.to} onClick={() => setOpen(false)}><Database /><span>{source.action.label}<small>{source.name}</small></span></Link>
              : (
                <button type="button" onClick={() => { close(); source.action.run?.(); }}>
                  <Database /><span>{source.action.label}<small>{source.name}</small></span>
                </button>
              )
          )}
          {!(source && source.live) && (
            <button type="button" onClick={() => { close(); action.run(); }}>
              {action.icon ? <action.icon /> : <RotateCcw />}{action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
