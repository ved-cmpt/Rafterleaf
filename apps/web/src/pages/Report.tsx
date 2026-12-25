import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { PROJECT } from '../data/seed';
import { formatDate, formatFullDate } from '../domain/dates';
import { GROUPS, reportCsv, WEEK, weeklyReport, type Group, type ReportRow } from '../domain/report';
import { useDemo } from '../ui/demo';
import { GROUP_LABEL } from '../ui/labels';
import { Page } from '../ui/Page';
import { NotFound } from './NotFound';

const MEANING: Record<Group, string> = {
  received: 'Deliveries with a receipt dated this week.',
  late: 'Nothing received, and the expected date is after the required date. Either date falls in this week.',
  no_date: 'Required this week, with no expected date and no receipt.',
  review: 'Work orders planned this week that need a document review, and follow-ups waiting for a decision.',
};
const COLUMNS = ['Work order', 'Purchase order', 'Required', 'Expected', 'Received', 'What the records show'];

function download(rows: ReportRow[]) {
  // The byte order mark makes spreadsheet apps read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(['\uFEFF', reportCsv(rows, GROUP_LABEL)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `cedar-yard-week-${WEEK.start}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Records({ group, rows }: { group: Group; rows: ReportRow[] }) {
  return (
    <section className="report-group" aria-labelledby={`group-${group}`}>
      <h3 id={`group-${group}`}>{GROUP_LABEL[group]} ({rows.length})</h3>
      {rows.length === 0 ? (
        <p>No records this week.</p>
      ) : (
        <table className="orders" role="table" aria-labelledby={`group-${group}`}>
          <thead role="rowgroup">
            <tr role="row">{COLUMNS.map((c) => <th key={c} scope="col" role="columnheader">{c}</th>)}</tr>
          </thead>
          <tbody role="rowgroup">
            {rows.map(({ order, delivery, detail }) => (
              <tr key={`${order.id} ${detail}`} role="row">
                <th scope="row" role="rowheader">
                  <Link to={`/orders/${order.id}`}>{order.id}</Link>
                  <span>{order.title}</span>
                </th>
                <td role="cell" data-label="PO">{delivery?.poNumber ?? 'None'}</td>
                <td role="cell" data-label="Required">{delivery ? formatDate(delivery.required) : 'None'}</td>
                <td role="cell" data-label="Expected">{delivery ? (delivery.expected ? formatDate(delivery.expected) : 'No date') : 'None'}</td>
                <td role="cell" data-label="Received">{delivery ? (delivery.received ? formatDate(delivery.received) : 'No receipt') : 'None'}</td>
                <td role="cell" data-label="Records show">
                  <span className={group === 'received' ? undefined : 'flag amber'}>{detail}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function Report() {
  const { state } = useDemo();
  const { group } = useParams();
  const heading = useRef<HTMLHeadingElement>(null);
  const lastGroup = useRef(group);
  // Page moves focus when the page opens. This covers moving between counts.
  useEffect(() => {
    if (lastGroup.current === group) return;
    lastGroup.current = group;
    heading.current?.focus();
  }, [group]);

  const selected = GROUPS.find((g) => g === group);
  if (group && !selected) return <NotFound />;
  const report = weeklyReport(state);
  const shown = selected ? [selected] : GROUPS;

  return (
    <Page
      title="Weekly report"
      heading={`${PROJECT.name} weekly report`}
      intro={`${formatDate(WEEK.start)} to ${formatFullDate(WEEK.end)}, as of the simulated clock. Every number is counted from the records. Select one to see them.`}
    >
      {state.dateChanged && <p className="notice amber">This report includes the simulated PO-318 date change.</p>}
      <table className="counts" role="table">
        <caption className="sr-only">Counts for the week</caption>
        <thead className="sr-only" role="rowgroup">
          <tr role="row">
            {['Group', 'Count', 'What is counted'].map((c) => <th key={c} scope="col" role="columnheader">{c}</th>)}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {GROUPS.map((g) => (
            <tr key={g} role="row" className={g === selected ? 'selected' : undefined}>
              <th scope="row" role="rowheader">{GROUP_LABEL[g]}</th>
              <td role="cell">
                <Link
                  to={`/report/${g}`}
                  aria-current={g === selected ? 'true' : undefined}
                  aria-label={`${GROUP_LABEL[g]}: ${report[g].length}. Show the records`}
                >
                  {report[g].length}
                </Link>
              </td>
              <td role="cell">{MEANING[g]}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="report-head">
        <h2 ref={heading} tabIndex={-1}>{selected ? `Records: ${GROUP_LABEL[selected].toLowerCase()}` : 'All records in this report'}</h2>
        <div className="actions">
          {selected && <Link to="/report">Show all groups</Link>}
          <button type="button" className="btn" onClick={() => download(shown.flatMap((g) => report[g]))}>
            Download {selected ? 'these records' : 'all records'} as CSV
          </button>
          <button type="button" className="btn" onClick={() => window.print()}>Print</button>
        </div>
      </div>
      {shown.map((g) => <Records key={g} group={g} rows={report[g]} />)}
    </Page>
  );
}
