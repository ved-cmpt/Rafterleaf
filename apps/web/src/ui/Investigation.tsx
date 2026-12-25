import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CaseStatus } from '../domain/cases';
import type { Claim, Finding } from '../domain/findings';
import type { SourceKey } from '../domain/evidence';
import { Citation } from './Citation';
import { EvidencePanel } from './EvidencePanel';
import { CASE_STATUS_LABEL } from './labels';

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

export function Answer({ heading, status, claims, claimsTitle, limits, limitsTitle, children, open, selected, level: Heading = 'h2' }: {
  heading: string;
  status?: CaseStatus;
  claims: Claim[];
  claimsTitle?: string;
  limits: string[];
  limitsTitle?: string;
  /** Shown between the claims and the limits. */
  children?: ReactNode;
  open: OpenSource;
  selected: SourceKey;
  level?: 'h2' | 'h3';
}) {
  return (
    <section className="answer">
      {status && (
        <p className="status">
          Status: <span className={status === 'answered' ? 'flag green' : 'flag amber'}>{CASE_STATUS_LABEL[status]}</span>
        </p>
      )}
      <Heading>{heading}</Heading>
      {claimsTitle && <h3>{claimsTitle}</h3>}
      <ul className="claims">
        {claims.map((claim) => (
          <li key={claim.text}>
            <p>{claim.text}</p>
            <p className="cites">
              {claim.sources.map((key) => <Citation key={key} source={key} open={open} selected={selected} />)}
            </p>
          </li>
        ))}
      </ul>
      {children}
      {limits.length > 0 && (
        <div className="limits">
          {limitsTitle ? <h3>{limitsTitle}</h3> : <p>The records do not show:</p>}
          <ul>{limits.map((limit) => <li key={limit}>{limit}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

export const findingHeading = ({ canFollowUp, order }: Finding) =>
  canFollowUp ? `What is holding up ${order.id}?` : `What do the records show for ${order.id}?`;

export const claimSources = (claims: Claim[]) => [...new Set(claims.flatMap((c) => c.sources))];
export const findingSources = (finding: Finding) => claimSources(finding.claims);

/** The most useful source to show first: the delivery or document behind the finding. */
export const leadSource = (finding: Finding): SourceKey => {
  const lead = finding.claims.find((c) => !c.sources[0]?.includes(':Orders:')) ?? finding.claims[0];
  const key = lead?.sources[0];
  if (!key) throw new Error(`${finding.order.id} has no sources`);
  return key;
};
