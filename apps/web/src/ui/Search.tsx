import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { casePath, CASES } from '../domain/cases';
import { StatusChip } from './Chip';
import { ClipboardList, Search as SearchIcon, Sparkles } from './icons';
import { CASE_STATUS } from './labels';

export interface SearchOrder {
  id: string;
  title: string;
  poNumber: string | null;
  equipmentTag: string | null;
  /** Set once a person confirmed the tag, which settles the guided question about it. */
  confirmedTag?: string | null;
}

export interface SearchProps {
  /** Null while the live server has not sent them. */
  orders: SearchOrder[] | null;
  base: string;
  onClose: () => void;
}

const SHOWN_AT_FIRST = 3;

/** Finds a work order or one of the four guided questions. It matches text and answers nothing itself. */
export function Search({ orders, base, onClose }: SearchProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const id = useId();
  const navigate = useNavigate();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const words = text.trim().toLowerCase();
  const has = (...values: (string | null | undefined)[]) => values.some((v) => v?.toLowerCase().includes(words));
  const questions = CASES.filter((c) => has(c.question)).map((c) => {
    const settled = c.status === 'needs_input' && orders?.some((o) => o.id === c.orderId && o.confirmedTag);
    return { to: casePath(c), icon: Sparkles, label: c.question, status: CASE_STATUS[settled ? 'answered' : c.status] };
  });
  const found = (orders ?? [])
    .filter((o) => has(o.id, o.title, `${o.id} ${o.title}`, o.poNumber, o.equipmentTag, o.confirmedTag))
    .slice(0, words ? undefined : SHOWN_AT_FIRST)
    .map((o) => ({ to: `/orders/${o.id}`, icon: ClipboardList, label: `${o.id} ${o.title}`, status: null }));
  const options = [...questions, ...found];
  const go = (to: string | undefined) => {
    if (!to) return;
    onClose();
    void navigate(base + to);
  };

  const move = (to: number) => {
    const next = (to + options.length) % Math.max(options.length, 1);
    setActive(next);
    list.current?.querySelectorAll('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' });
  };

  const group = (heading: string, items: typeof options, from: number) =>
    items.length > 0 && (
      <div role="group" aria-labelledby={`${id}-${from}-h`}>
        <h2 id={`${id}-${from}-h`} role="presentation">{heading}</h2>
        {items.map(({ to, icon: IconOf, label, status }, i) => (
          <div
            key={to}
            id={`${id}-${from + i}`}
            role="option"
            aria-selected={active === from + i}
            onClick={() => go(to)}
          >
            <IconOf />
            <span>{label}</span>
            {status && <StatusChip status={status} />}
          </div>
        ))}
      </div>
    );

  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Search"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="palette-field">
        <SearchIcon />
        <input
          type="text"
          role="combobox"
          aria-label="Search work orders and guided questions"
          aria-expanded={options.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={options[active] ? `${id}-${active}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          autoFocus
          placeholder="Order, purchase order, tag or title"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            const to = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: options.length - 1 }[e.key];
            if (to !== undefined && !(text && (e.key === 'Home' || e.key === 'End'))) {
              e.preventDefault();
              move(to);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              go(options[active]?.to);
            }
          }}
        />
      </div>
      <div className="palette-list">
        <div ref={list} id={`${id}-list`} role="listbox" aria-label="Results">
          {group('Guided questions', questions, 0)}
          {group('Work orders', found, questions.length)}
        </div>
        {orders === null && <p>Loading work orders from the live server.</p>}
        {options.length === 0 && orders !== null && <p>No match. Try a work order, purchase order or tag.</p>}
      </div>
      <p className="sr-only" role="status">{words && `${options.length} ${options.length === 1 ? 'result' : 'results'}`}</p>
    </dialog>
  );
}
