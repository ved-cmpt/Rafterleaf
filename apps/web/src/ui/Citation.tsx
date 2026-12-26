import { use } from 'react';
import type { SourceKey } from '../domain/evidence';
import { EvidenceContext } from './evidence';

export type OpenSource = (key: SourceKey, from: HTMLElement) => void;

export interface Sourcing {
  open: OpenSource;
  selected: SourceKey;
}

/** The button that opens the record behind a statement. */
export function Citation({ source, open, selected, iconOnly = false }: Sourcing & { source: SourceKey; iconOnly?: boolean }) {
  const { icon: IconOf, tab, label } = use(EvidenceContext).head(source);
  return (
    <button
      type="button"
      className="cite"
      aria-label={`Open source: ${label}`}
      aria-pressed={source === selected}
      onClick={(e) => open(source, e.currentTarget)}
    >
      <IconOf />
      {!iconOnly && tab}
    </button>
  );
}

export function Citations({ sources, ...sourcing }: Sourcing & { sources: SourceKey[] }) {
  return <div className="cites">{sources.map((key) => <Citation key={key} source={key} {...sourcing} />)}</div>;
}
