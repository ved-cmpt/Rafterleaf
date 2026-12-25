import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { OrderStatus } from '../../data/types';
import { formatDate } from '../../domain/dates';
import { FOLLOW_UP_LABEL, STATUS_LABEL } from '../../ui/labels';
import { Page } from '../../ui/Page';
import type { FindingSummary, OrderListItem } from '../api-types';
import { useLoad, useWorkspace, type Call } from '../live';
import { LoadStatus } from '../Status';

const COLUMNS = ['Work order', 'Status', 'Planned', 'Purchase order', 'What the records show'];
const TYPING_PAUSE_MS = 300;
const FINE: FindingSummary['kind'][] = ['on_forecast', 'received', 'received_late', 'document_current'];

export async function allOrders(call: Call, signal: AbortSignal, query: { q?: string; status?: string } = {}) {
  const items: OrderListItem[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: OrderListItem[]; nextCursor: string | null } = await call('GET /orders', { query: { ...query, limit: 50, cursor }, signal });
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

export function LiveOrders() {
  const { session } = useWorkspace();
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<OrderStatus | ''>('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const load = useLoad(`orders ${status} ${q}`, async (call, signal) => {
    const [orders, followUps] = await Promise.all([allOrders(call, signal, { q, status }), call('GET /follow-ups', { signal })]);
    return { orders, followUps: followUps.items };
  });
  const orders = load.data?.orders;

  return (
    <Page title="Work orders" heading={`${session.project.name} work orders`} intro="Read from the live server. Each result below was worked out there.">
      <div className="tools">
        <label className="search">
          <span>Search by order, title, purchase order or tag</span>
          <input type="search" maxLength={100} value={typed} onChange={(e) => setTyped(e.target.value)} />
        </label>
        <label className="search">
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as OrderStatus | '')}>
            <option value="">Any status</option>
            {Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <LoadStatus load={load} />
      {orders && <p className="sr-only" role="status">{orders.length} work orders shown</p>}
      {orders?.length === 0 && (
        <div className="empty">
          <p>No work orders match.</p>
          <button type="button" className="btn" onClick={() => { setTyped(''); setQ(''); setStatus(''); }}>Clear search and status</button>
        </div>
      )}
      {orders && orders.length > 0 && (
        <table className="orders" role="table" aria-label="Work orders">
          <thead role="rowgroup">
            <tr role="row">{COLUMNS.map((c) => <th key={c} scope="col" role="columnheader">{c}</th>)}</tr>
          </thead>
          <tbody role="rowgroup">
            {orders.map((o) => {
              const followUp = load.data?.followUps.find((f) => f.orderId === o.id);
              return (
                <tr key={o.id} role="row">
                  <th scope="row" role="rowheader">
                    <Link to={`/live/orders/${o.id}`}>{o.id}</Link>
                    <span>{o.title}</span>
                  </th>
                  <td role="cell" data-label="Status">{STATUS_LABEL[o.status]}</td>
                  <td role="cell" data-label="Planned">{formatDate(o.planned)}</td>
                  <td role="cell" data-label="PO">{o.poNumber ?? 'None'}</td>
                  <td role="cell" data-label="Records show">
                    <span className={FINE.includes(o.finding.kind) ? undefined : 'flag amber'}>{o.finding.summary}</span>
                    {!o.equipmentTag && <span className="sub">No equipment tag</span>}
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
