import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Finding } from '../domain/findings';
import type { SourceKey } from '../domain/evidence';
import { Citation } from './Citation';
import { EvidencePanel } from './EvidencePanel';

export type OpenSource = (key: SourceKey, from: HTMLElement) => void;

/** Main content beside an evidence panel. Citations move focus there and back. */
export function WithEvidence({ sources, initial, level, main, extra }: {
  sources: SourceKey[];
  initial: SourceKey;
  level?: 'h2' | 'h3';
  main: (open: OpenSource, selected: SourceKey) => ReactNode;
  extra?: (open: OpenSource, selected: SourceKey) => ReactNode;
}) {
  const [selected, setSelected] = useState(initial);
  const [opened, setOpened] = useState<{ from: HTMLElement } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!opened) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, [opened]);

  const open: OpenSource = (key, from) => {
    setSelected(key);
    setOpened({ from });
  };

  return (
    <div className="split">
      <div className="split-main">{main(open, selected)}</div>
      <EvidencePanel
        sources={sources}
        selected={selected}
        onSelect={setSelected}
        onBack={opened && (() => {
          if (opened.from.isConnected) opened.from.focus();
          setOpened(null);
        })}
        headingRef={heading}
        level={level}
      />
      {extra && <div className="split-extra">{extra(open, selected)}</div>}
    </div>
  );
}

export function Answer({ finding, open, selected, level: Heading = 'h2' }: {
  finding: Finding;
  open: OpenSource;
  selected: SourceKey;
  level?: 'h2' | 'h3';
}) {
  return (
    <section className="answer">
      <Heading>{finding.canFollowUp ? `What is holding up ${finding.order.id}?` : `What do the records show for ${finding.order.id}?`}</Heading>
      <ul className="claims">
        {finding.claims.map((claim) => (
          <li key={claim.text}>
            <p>{claim.text}</p>
            <p className="cites">
              {claim.sources.map((key) => <Citation key={key} source={key} open={open} selected={selected} />)}
            </p>
          </li>
        ))}
      </ul>
      {finding.limits.length > 0 && (
        <div className="limits">
          <p>The records do not show:</p>
          <ul>{finding.limits.map((limit) => <li key={limit}>{limit}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

export const findingSources = (finding: Finding) => [...new Set(finding.claims.flatMap((c) => c.sources))];

/** The most useful source to show first: the delivery or document behind the finding. */
export const leadSource = (finding: Finding): SourceKey => {
  const lead = finding.claims.find((c) => !c.sources[0]?.includes(':Orders:')) ?? finding.claims[0];
  const key = lead?.sources[0];
  if (!key) throw new Error(`${finding.order.id} has no sources`);
  return key;
};
