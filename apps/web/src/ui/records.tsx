import type { ReactNode } from 'react';
import type { Asset, Clause, Delivery, FieldNote, WorkOrder } from '../data/types';
import { formatDate, formatFullDate } from '../domain/dates';
import { STATUS_LABEL } from './labels';

/* How a record looks as evidence, wherever it was read from. */

const blank = <span className="blank">blank</span>;
const date = (value: string | null) => (value ? formatDate(value) : blank);

export interface SheetKind<T> {
  file: string;
  columns: { label: string; cell: (row: T) => ReactNode }[];
}

export const DELIVERY_SHEET: SheetKind<Pick<Delivery, 'poNumber' | 'item' | 'required' | 'expected' | 'received'>> = {
  file: 'Purchase orders, Deliveries sheet',
  columns: [
    { label: 'PO', cell: (d) => d.poNumber },
    { label: 'Item', cell: (d) => d.item },
    { label: 'Required', cell: (d) => date(d.required) },
    { label: 'Expected', cell: (d) => date(d.expected) },
    { label: 'Received', cell: (d) => date(d.received) },
  ],
};

export const ORDER_SHEET: SheetKind<Pick<WorkOrder, 'id' | 'status' | 'poNumber' | 'equipmentTag'>> = {
  file: 'Work orders, Orders sheet',
  columns: [
    { label: 'Order', cell: (o) => o.id },
    { label: 'Status', cell: (o) => STATUS_LABEL[o.status] },
    { label: 'PO', cell: (o) => o.poNumber ?? blank },
    { label: 'Equipment tag', cell: (o) => o.equipmentTag ?? blank },
  ],
};

export const ASSET_SHEET: SheetKind<{ tag: Asset['tag']; zone: string; description: string }> = {
  file: 'Asset register, Assets sheet',
  columns: [
    { label: 'Tag', cell: (a) => a.tag },
    { label: 'Zone', cell: (a) => a.zone },
    { label: 'Description', cell: (a) => a.description },
  ],
};

/** Rows numbered as in the source sheet, with the cited one marked. */
export function Sheet<T>({ kind: { file, columns }, rows, cited }: {
  kind: SheetKind<T>;
  rows: readonly { row: T; n: number }[];
  cited: number;
}) {
  return (
    <div className="sheet-scroll" tabIndex={0} role="region" aria-label={`${file}, rows near ${cited}`}>
      {/* Explicit roles keep the table semantics when phones restyle rows as blocks. */}
      <table className="sheet" role="table">
        <caption>{file}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">Row</th>
            {columns.map((c) => <th scope="col" role="columnheader" key={c.label}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map(({ row, n }) => (
            <tr key={n} role="row" className={n === cited ? 'cited' : undefined}>
              <th scope="row" role="rowheader">{n}{n === cited && <span className="sr-only"> (cited row)</span>}</th>
              {columns.map((c) => <td key={c.label} role="cell" data-label={c.label}>{c.cell(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One page of a document revision with the cited clause marked. */
export function Paper({ document: doc, clause }: {
  document: { documentId: string; title: string; revision: number; pages?: number; clauses: Clause[] };
  clause: Pick<Clause, 'page' | 'number'>;
}) {
  return (
    <article className="paper">
      <header>
        <span>{doc.documentId} {doc.title}</span>
        <span className="rev">Revision {doc.revision}</span>
      </header>
      <ol>
        {doc.clauses.filter((c) => c.page === clause.page).map((c) => (
          <li key={c.number} value={c.number}>
            {c.number === clause.number ? <mark>{c.text}</mark> : c.text}
          </li>
        ))}
      </ol>
      <footer>Page {clause.page}{doc.pages && ` of ${doc.pages}`}</footer>
    </article>
  );
}

export function NotePaper({ note }: { note: Pick<FieldNote, 'id' | 'date' | 'text'> }) {
  return (
    <article className="paper">
      <header>
        <span>Field note {note.id}</span>
        <span>{formatFullDate(note.date)}</span>
      </header>
      <p><mark>{note.text}</mark></p>
    </article>
  );
}
