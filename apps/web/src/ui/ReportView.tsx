import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { IsoDate } from '../data/types';
import { formatDate } from '../domain/dates';
import type { Group } from '../domain/report';
import { Toggle } from './AnswerCard';
import { useBase } from './base';
import { Chip, Tile } from './Chip';
import { Citation, type Sourcing } from './Citation';
import { ChevronRight, CircleQuestion } from './icons';
import { GROUP_STATUS } from './labels';
import { Page } from './Page';
import { spanText, Timeline, type TimelineRow } from './Timeline';
import { SHOWN_GROUPS, type Week, type WeekRow } from './week';
import { WithSources } from './WithSources';

export interface ReportData {
  week: Week;
  weekStart: IsoDate;
  weekEnd: IsoDate;
  asOf: IsoDate;
  timeline: TimelineRow[];
  labels: Record<Group, string>;
  /** What each count includes. */
  meaning: Record<Group, string>;
}

const headingId = (group: Group) => `group-${group}`;

function Row({ group, row, ...sourcing }: Sourcing & { group: Group; row: WeekRow }) {
  const base = useBase();
  const { tone, icon } = GROUP_STATUS[group];
  return (
    <li>
      <Tile tone={tone} icon={icon} />
      <div>
        <Link to={`${base}/orders/${row.orderId}`}>{row.title}</Link>
        <p>{row.orderId}, {row.line}</p>
      </div>
      <Citation source={row.source} {...sourcing} />
      <ChevronRight />
    </li>
  );
}

function GroupCard({ group, label, rows, alone, path, ...sourcing }: Sourcing & {
  group: Group;
  label: string;
  rows: WeekRow[];
  /** Shown without the other groups. */
  alone: boolean;
  path: (group: Group | null) => string;
}) {
  const { tone, icon } = GROUP_STATUS[group];
  return (
    <section className="card" aria-labelledby={headingId(group)}>
      <div className="card-head">
        <h2 id={headingId(group)} tabIndex={-1}>{label}</h2>
        {alone
          ? <Link className="deliveries-all" to={path(null)}>Show all groups</Link>
          : (
            <Link to={path(group)} aria-label={`${label}: ${rows.length}. Show the records`}>
              <Chip tone={tone} icon={icon}>{rows.length}</Chip>
            </Link>
          )}
      </div>
      {rows.length === 0
        ? <p className="deliveries-none">No records this week.</p>
        : <ul className="deliveries-rows">{rows.map((row) => <Row key={`${row.orderId} ${row.line}`} group={group} row={row} {...sourcing} />)}</ul>}
    </section>
  );
}

/** The weekly report. Every count is the length of the list under it. */
export function ReportView({ data, selected, path, notice, actions }: {
  data: ReportData | null;
  selected: Group | null;
  path: (group: Group | null) => string;
  notice?: ReactNode;
  actions?: ReactNode;
}) {
  const base = useBase();
  const last = useRef(selected);
  // Page moves focus when the page opens. This covers moving between one group and all of them.
  useEffect(() => {
    const group = selected ?? last.current;
    if (last.current === selected || !group) return;
    last.current = selected;
    document.getElementById(headingId(group))?.focus();
  }, [selected]);

  if (!data) return <Page title="Deliveries" heading="Deliveries this week">{notice}</Page>;
  const { week, weekStart, weekEnd, asOf, timeline, labels, meaning } = data;
  const sources = SHOWN_GROUPS.flatMap((g) => week[g].map((r) => r.source));
  const schedule = (
    <section key="schedule" className="card" aria-labelledby="schedule">
      <div className="card-head"><h2 id="schedule">Needed and expected</h2></div>
      <Timeline rows={timeline} today={asOf} base={base} />
      <Toggle icon={CircleQuestion} label="What each group counts">
        <ul>{SHOWN_GROUPS.map((g) => <li key={g}><b>{labels[g]}:</b> {meaning[g]}</li>)}</ul>
      </Toggle>
    </section>
  );
  return (
    <Page
      title={selected ? `Deliveries: ${labels[selected].toLowerCase()}` : 'Deliveries'}
      heading="Deliveries this week"
      sub={`${spanText(weekStart, weekEnd)}, ${weekEnd.slice(0, 4)}, as of ${formatDate(asOf)} on a simulated clock`}
      actions={actions}
    >
      {notice}
      <WithSources drawer sources={[...new Set(sources)]} initial={sources[0] ?? ''}>
        {(sourcing) => (
          <div className="deliveries-two">
            {!selected && schedule}
            <div key="groups" className="stack">
              {(selected ? [selected] : SHOWN_GROUPS).map((g) => (
                <GroupCard key={g} group={g} label={labels[g]} rows={week[g]} alone={g === selected} path={path} {...sourcing} />
              ))}
            </div>
            {selected && schedule}
          </div>
        )}
      </WithSources>
    </Page>
  );
}
