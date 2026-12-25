import { use, type Ref } from 'react';
import type { SourceKey } from '../domain/evidence';
import { EvidenceContext } from './evidence';

export function EvidencePanel({ sources, selected, onSelect, onBack, headingRef, level: Heading = 'h2' }: {
  sources: SourceKey[];
  selected: SourceKey;
  onSelect: (key: SourceKey) => void;
  /** Present when a citation opened the panel, so focus can go back to it. */
  onBack: (() => void) | null;
  headingRef: Ref<HTMLHeadingElement>;
  level?: 'h2' | 'h3';
}) {
  const { label, Source } = use(EvidenceContext);
  const listed = sources.includes(selected) ? sources : [...sources, selected];
  return (
    <section
      className="evidence"
      aria-label="Evidence"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onBack?.();
      }}
    >
      <div className="evidence-head">
        <Heading ref={headingRef} tabIndex={-1}>{label(selected)}</Heading>
        {onBack && <button type="button" className="link" onClick={onBack}>Back to where I was</button>}
      </div>
      <Source key={selected} source={selected} />
      <div className="source-list">
        <p>All sources</p>
        <ul>
          {listed.map((key) => (
            <li key={key}>
              <button type="button" className="link" aria-pressed={key === selected} onClick={() => onSelect(key)}>
                {label(key)}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
