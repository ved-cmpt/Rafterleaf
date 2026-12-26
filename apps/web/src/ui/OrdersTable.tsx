import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { IsoDate, OrderStatus } from '../data/types';
import { needsPerson, type FactKind } from '../domain/brief';
import { formatDate } from '../domain/dates';
import type { FollowUp } from '../domain/workflow';
import { Chip, StatusChip, Tile } from './Chip';
import { ClipboardList, Search } from './icons';
import { FOLLOW_UP_STATUS, kindStatus, ORDER_STATUS } from './labels';

export interface OrderRow {
  id: string;
  title: string;
  status: OrderStatus;
  zone: string;
  planned: IsoDate;
  kind: FactKind;
  /** Days after the required date, for the forecast or the receipt. */
  gap: number | null;
  equipmentTag: string | null;
  /** The tag a person confirmed in the follow-up. The order itself stays blank. */
  confirmedTag: string | null;
  followUp: FollowUp['state'] | null;
}

const FILTERS = {
  all: { label: 'All', test: () => true },
  attention: { label: 'Needs attention', test: (o: OrderRow) => needsPerson(o.kind) },
  waiting: { label: 'Waiting on materials', test: (o: OrderRow) => o.status === 'waiting_materials' },
  received: { label: 'Delivery received', test: (o: OrderRow) => o.kind === 'received' || o.kind === 'received_late' },
  no_tag: { label: 'No equipment tag', test: (o: OrderRow) => !o.equipmentTag && !o.confirmedTag },
} as const;
type Filter = keyof typeof FILTERS;

const COLUMNS = ['Work order', 'Status', 'Zone', 'Planned', 'Delivery', 'Equipment'];

export function OrderSearch({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  return (
    <label className="orders-search">
      <Search />
      <span className="sr-only">Search by order, title, purchase order or tag</span>
      <input type="search" maxLength={100} placeholder="Order, title, PO or tag" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** Work orders under filter tabs. `rows` is what the search found, or null until something has loaded. */
export function OrdersTable({ rows, base, tools, busy = false, onClear }: {
  rows: OrderRow[] | null;
  base: string;
  /** Search and other choices, beside the tabs. */
  tools: ReactNode;
  busy?: boolean;
  onClear: () => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const shown = rows?.filter(FILTERS[filter].test);
  return (
    <section className="card orders-card" aria-label="Work order list" aria-busy={busy}>
      <div className="orders-bar">
        <div className="tabs" role="group" aria-label="Show">
          {(Object.keys(FILTERS) as Filter[]).map((key) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {FILTERS[key].label} {rows && <span>{rows.filter(FILTERS[key].test).length}</span>}
            </button>
          ))}
        </div>
        <div className="orders-tools">{tools}</div>
      </div>
      <p className="sr-only" role="status">{shown && !busy && `${shown.length} ${shown.length === 1 ? 'work order' : 'work orders'} shown`}</p>
      {shown?.length === 0 && !busy && (
        <div className="empty">
          <Tile tone="grey" icon={ClipboardList} />
          <h2>No work orders match</h2>
          <p>Try another word, or show the whole list again.</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setFilter('all');
              onClear();
            }}
          >
            Show all work orders
          </button>
        </div>
      )}
      {/* Explicit roles keep the table semantics when phones lay the rows out as cards. */}
      {shown && shown.length > 0 && (
        <table className="orders-table" role="table" aria-label="Work orders">
          <thead role="rowgroup">
            <tr role="row">{COLUMNS.map((c) => <th key={c} scope="col" role="columnheader">{c}</th>)}</tr>
          </thead>
          <tbody role="rowgroup">{shown.map((order) => <Row key={order.id} order={order} base={base} />)}</tbody>
        </table>
      )}
    </section>
  );
}

function Row({ order, base }: { order: OrderRow; base: string }) {
  const tag = order.equipmentTag ?? order.confirmedTag;
  const followUp = order.followUp && FOLLOW_UP_STATUS[order.followUp];
  return (
    <tr role="row">
      <th scope="row" role="rowheader">
        <Link to={`${base}/orders/${order.id}`}><b>{order.title}</b> <span>{order.id}</span></Link>
      </th>
      <td role="cell" className="wide"><StatusChip status={ORDER_STATUS[order.status]} /></td>
      <td role="cell" className="wide">{order.zone}</td>
      <td role="cell" className="orders-planned">{formatDate(order.planned)}</td>
      <td role="cell" className="orders-chips">
        <StatusChip status={kindStatus(order.kind, order.gap)} />
        {followUp && <Chip tone={followUp.tone} icon={followUp.icon}>Follow-up: {followUp.label.toLowerCase()}</Chip>}
      </td>
      <td role="cell" className={tag ? 'wide' : 'orders-no-tag'}>
        {tag ?? <Chip tone="red">Missing</Chip>}
        {order.confirmedTag && <small>Confirmed</small>}
      </td>
    </tr>
  );
}
