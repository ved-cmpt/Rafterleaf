import { use, type Ref } from 'react';
import type { SourceKey } from '../domain/evidence';
import { EvidenceContext } from './evidence';
import { Tile } from './Chip';

/** The record behind a statement. Beside the answer on wide screens, a sheet from the bottom on phones. */
export function SourcePanel({ sources, selected, onSelect, onBack, headingRef, drawer = false, level: Heading = 'h2' }: {
  sources: SourceKey[];
  selected: SourceKey;
  onSelect?: (key: SourceKey) => void;
  /** Present when a citation opened the panel, so focus can go back to it. */
  onBack?: (() => void) | null;
  headingRef?: Ref<HTMLHeadingElement>;
  /** Hidden until a citation opens it, at every width. */
  drawer?: boolean;
  level?: 'h2' | 'h3';
}) {
  const { head, Source } = use(EvidenceContext);
  const listed = sources.includes(selected) ? sources : [...sources, selected];
  const { icon, name, where } = head(selected);
  return (
    <section
      className={['card source', drawer && 'drawer', onBack && 'open'].filter(Boolean).join(' ')}
      aria-label="Source record"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onBack?.();
      }}
    >
      <div className="source-tabs">
        {listed.map((key) => (
          <button key={key} type="button" aria-pressed={key === selected} onClick={() => onSelect?.(key)}>{head(key).tab}</button>
        ))}
      </div>
      <div className="source-body">
        <div className="source-head">
          <Tile tone="green" icon={icon} mid />
          <div>
            <Heading ref={headingRef} tabIndex={-1}>{name}</Heading>
            <p>{where}</p>
          </div>
          {onBack && <button type="button" className="link source-back" onClick={onBack}>Back to the answer</button>}
        </div>
        <Source key={selected} source={selected} />
      </div>
      {onBack && <button type="button" className="btn source-close" onClick={onBack}>Close source</button>}
    </section>
  );
}
