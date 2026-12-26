import type { ReactNode } from 'react';
import type { Asset, Clause, Delivery, FieldNote, WorkOrder } from '../data/types';
import { formatDate } from '../domain/dates';

/* How a record looks as evidence, wherever it was read from: a spreadsheet, a page or a site note. */

const blank = <span className="blank">blank</span>;
const date = (value: string | null) => (value ? formatDate(value) : blank);

export interface SheetKind<T> {
  file: string;
  columns: { label: string; cell: (row: T) => ReactNode }[];
}

/* The panel's heading and tabs carry the full number, so the narrow column leaves out the prefix. */
export const DELIVERY_SHEET: SheetKind<Pick<Delivery, 'poNumber' | 'item' | 'required' | 'expected' | 'received'>> = {
  file: 'Deliveries sheet',
  columns: [
    { label: 'PO', cell: (d) => d.poNumber.replace(/^PO-/, '') },
    { label: 'Item', cell: (d) => d.item },
    { label: 'Needed', cell: (d) => date(d.required) },
    { label: 'Expected', cell: (d) => date(d.expected) },
    { label: 'Received', cell: (d) => date(d.received) },
  ],
};

export const ORDER_SHEET: SheetKind<Pick<WorkOrder, 'id' | 'title' | 'poNumber' | 'equipmentTag'>> = {
  file: 'Orders sheet',
  columns: [
    { label: 'WO', cell: (o) => o.id.replace(/^WO-/, '') },
    { label: 'Title', cell: (o) => o.title },
    { label: 'PO', cell: (o) => o.poNumber ?? blank },
    { label: 'Tag', cell: (o) => o.equipmentTag ?? blank },
  ],
};

export const ASSET_SHEET: SheetKind<{ tag: Asset['tag']; zone: string; description: string }> = {
  file: 'Assets sheet',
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
      <table className="sheet">
        <thead>
          <tr><th scope="col">Row</th>{columns.map((c) => <th scope="col" key={c.label}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(({ row, n }) => (
            <tr key={n} className={n === cited ? 'cited' : undefined}>
              <th scope="row">{n}{n === cited && <span className="sr-only"> (cited row)</span>}</th>
              {columns.map((c) => <td key={c.label}>{c.cell(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One page of a document revision with the cited clause marked. */
export function Paper({ document: doc, clause }: {
  document: { documentId: string; title: string; revision: number; approval: string; pages?: number; clauses: Clause[] };
  clause: Pick<Clause, 'page' | 'number'>;
}) {
  return (
    <article className="paper">
      <header>
        <b>{doc.title}</b>
        <span>{doc.documentId}, revision {doc.revision}. {doc.approval === 'draft' ? 'Draft, not approved' : doc.approval.charAt(0).toUpperCase() + doc.approval.slice(1)}</span>
      </header>
      <ul>
        {doc.clauses.filter((c) => c.page === clause.page).map((c) => (
          <li key={c.number} className={c.number === clause.number ? 'hit' : undefined}>
            {c.number}. {c.number === clause.number ? <mark>{c.text}</mark> : c.text}
          </li>
        ))}
      </ul>
      <footer>Page {clause.page}{doc.pages && ` of ${doc.pages}`}</footer>
    </article>
  );
}

export function NotePaper({ note }: { note: Pick<FieldNote, 'id' | 'date' | 'text'> }) {
  return (
    <article className="sticky">
      <p><mark>{note.text}</mark></p>
      <footer>Written on site, {formatDate(note.date)}</footer>
    </article>
  );
}
