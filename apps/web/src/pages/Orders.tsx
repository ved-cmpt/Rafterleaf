import { useState } from 'react';
import { Link } from 'react-router';
import { PROJECT } from '../data/seed';
import { formatDate } from '../domain/dates';
import { allFindings, needsAttention, type Finding } from '../domain/findings';
import { currentDeliveries } from '../domain/records';
import { CaseList } from '../ui/CaseList';
import { useDemo } from '../ui/demo';
import { FOLLOW_UP_LABEL, STATUS_LABEL } from '../ui/labels';
import { Page } from '../ui/Page';

const FILTERS = {
  all: { label: 'All', test: () => true },
  attention: { label: 'Needs attention', test: (f: Finding) => needsAttention(f.kind) },
  no_tag: { label: 'No equipment tag', test: (f: Finding) => f.order.equipmentTag === null },
  received: { label: 'Delivery received', test: (f: Finding) => f.actualVariance !== null },
} as const;
type Filter = keyof typeof FILTERS;

const COLUMNS = ['Work order', 'Status', 'Planned', 'Delivery required', 'Delivery expected', 'What the records show'];

function expected({ delivery }: Finding) {
  if (!delivery) return 'No purchase order';
  if (delivery.received) return `Received ${formatDate(delivery.received)}`;
  return delivery.expected ? formatDate(delivery.expected) : 'No date';
}

export function Orders() {
  const { state } = useDemo();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const text = query.trim().toLowerCase();
  const findings = allFindings(currentDeliveries(state.dateChanged));
  const rows = findings.filter(
    (f) =>
      FILTERS[filter].test(f) &&
      [f.order.id, f.order.title, f.order.poNumber ?? '', f.order.equipmentTag ?? ''].some((v) => v.toLowerCase().includes(text)),
  );

  return (
    <Page title="Work orders" heading={`${PROJECT.name} work orders`}>
      {state.notice?.includes('reset') && <p className="notice">{state.notice}</p>}
      <section className="guided">
        <h2>Guided cases</h2>
        <p>Four questions with four kinds of result. Start with the first one.</p>
        <CaseList />
      </section>

      <h2 className="list-title">All work orders</h2>
      <div className="tools">
        <label className="search">
          <span>Search by order, purchase order or tag</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <fieldset className="filters">
          <legend>Show</legend>
          {(Object.keys(FILTERS) as Filter[]).map((key) => (
            <label key={key}>
              <input type="radio" name="filter" checked={filter === key} onChange={() => setFilter(key)} />
              <span>{FILTERS[key].label} ({findings.filter(FILTERS[key].test).length})</span>
            </label>
          ))}
        </fieldset>
      </div>

      <p className="sr-only" role="status">{rows.length} of {findings.length} work orders shown</p>
      {rows.length === 0 ? (
        <div className="empty">
          <p>No work orders match.</p>
          <button type="button" className="btn" onClick={() => { setQuery(''); setFilter('all'); }}>Clear search and filter</button>
        </div>
      ) : (
        // Explicit roles keep the table semantics when narrow screens restyle rows as blocks.
        <table className="orders" role="table" aria-label="Work orders">
          <thead role="rowgroup">
            <tr role="row">{COLUMNS.map((c) => <th key={c} scope="col" role="columnheader">{c}</th>)}</tr>
          </thead>
          <tbody role="rowgroup">
            {rows.map((f) => {
              const followUp = state.followUps[f.order.id];
              return (
                <tr key={f.order.id} role="row">
                  <th scope="row" role="rowheader">
                    <Link to={`/orders/${f.order.id}`}>{f.order.id}</Link>
                    <span>{f.order.title}</span>
                  </th>
                  <td role="cell" data-label="Status">{STATUS_LABEL[f.order.status]}</td>
                  <td role="cell" data-label="Planned">{formatDate(f.order.planned)}</td>
                  <td role="cell" data-label="Required">{f.delivery ? formatDate(f.delivery.required) : 'None'}</td>
                  <td role="cell" data-label="Expected">{expected(f)}</td>
                  <td role="cell" data-label="Records show">
                    <span className={needsAttention(f.kind) ? 'flag amber' : undefined}>{f.summary}</span>
                    {!f.order.equipmentTag && <span className="sub">No equipment tag</span>}
                    {followUp && <span className="sub">Follow-up: {FOLLOW_UP_LABEL[followUp.state].toLowerCase()}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Page>
  );
}
