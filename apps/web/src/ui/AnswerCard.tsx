import type { ReactNode } from 'react';
import type { BriefRow } from '../domain/brief';
import type { CaseStatus } from '../domain/cases';
import { StatusChip, Tile } from './Chip';
import { Citations, type Sourcing } from './Citation';
import { CircleQuestion, Sparkles, type Icon } from './icons';
import { CASE_STATUS, ROW_ICON } from './labels';

/** The question and the result on green. */
export function AnswerHead({ asked, headline, status, icon: IconOf = Sparkles, level: Heading = 'h2', headingRef }: {
  asked: string;
  headline: string;
  status?: CaseStatus;
  icon?: Icon;
  level?: 'h2' | 'h3';
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="answer-head">
      <p className="asked">
        <IconOf />
        {asked}
        {status && <><span className="sr-only"> Status: </span><StatusChip status={CASE_STATUS[status]} /></>}
      </p>
      <Heading ref={headingRef} tabIndex={-1}>{headline}</Heading>
    </header>
  );
}

/** One bold line, one quiet line and the source buttons for each record. */
export function FactRows({ rows, ...sourcing }: Sourcing & { rows: BriefRow[] }) {
  return (
    <ul className="rows">
      {rows.map((row) => (
        <li key={row.title}>
          <Tile tone={row.tone} icon={ROW_ICON[row.kind]} mid />
          <div className="says"><b>{row.title}</b><span>{row.detail}</span></div>
          <Citations sources={row.sources} {...sourcing} />
        </li>
      ))}
    </ul>
  );
}

/** What the records leave open, behind a toggle. */
export function Limits({ limits }: { limits: string[] }) {
  if (limits.length === 0) return null;
  return (
    <Toggle icon={CircleQuestion} label={`What the records do not say (${limits.length})`}>
      <ul>{limits.map((limit) => <li key={limit}>{limit}</li>)}</ul>
    </Toggle>
  );
}

export function Toggle({ icon: IconOf, label, children }: { icon: Icon; label: string; children: ReactNode }) {
  return (
    <details className="toggle">
      <summary><IconOf />{label}</summary>
      {children}
    </details>
  );
}
