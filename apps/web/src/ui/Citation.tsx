import { use } from 'react';
import type { SourceKey } from '../domain/evidence';
import { EvidenceContext } from './evidence';
import type { OpenSource } from './Investigation';

export function Citation({ source, open, selected }: { source: SourceKey; open: OpenSource; selected: SourceKey }) {
  const label = use(EvidenceContext).label(source);
  return (
    <button
      type="button"
      className="cite"
      aria-label={`Open source: ${label}`}
      aria-pressed={source === selected}
      onClick={(e) => open(source, e.currentTarget)}
    >
      {label}
    </button>
  );
}
