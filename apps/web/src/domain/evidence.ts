import { ASSETS, DELIVERIES, DOCUMENTS, NOTES, ORDERS } from '../data/seed';
import type { Asset, Clause, Delivery, DocumentRevision, FieldNote, IsoDate, WorkOrder } from '../data/types';
import { CHANGED_PO, findDelivery } from './records';

/** Row 1 of every sheet is the header. */
const FIRST_DATA_ROW = 2;
export const rowNumber = (index: number) => index + FIRST_DATA_ROW;

/** Stable reference to one row, note or clause, such as "PO-318@v1:Deliveries:8". */
export type SourceKey = string;

export type Source =
  | { kind: 'order'; key: SourceKey; row: number; order: WorkOrder }
  | { kind: 'delivery'; key: SourceKey; row: number; delivery: Delivery }
  | { kind: 'asset'; key: SourceKey; row: number; asset: Asset }
  | { kind: 'note'; key: SourceKey; note: FieldNote }
  | { kind: 'clause'; key: SourceKey; document: DocumentRevision; clause: Clause };

export const orderKey = (id: string) => `${id}@v1:Orders:${rowNumber(ORDERS.findIndex((o) => o.id === id))}`;
export const deliveryKey = ({ poNumber, version = 1 }: Delivery) =>
  `${poNumber}@v${version}:Deliveries:${rowNumber(DELIVERIES.findIndex((d) => d.poNumber === poNumber))}`;
export const assetKey = (tag: string) => `${tag}@v1:Assets:${rowNumber(ASSETS.findIndex((a) => a.tag === tag))}`;
export const noteKey = (id: string) => `${id}@v1`;
export const clauseKey = (doc: DocumentRevision, clause: Clause) =>
  `${doc.documentId}@${doc.revision}:p${clause.page}:c${clause.number}`;

const SOURCES: ReadonlyMap<SourceKey, Source> = new Map(
  [
    ...ORDERS.map((order, i): Source => ({ kind: 'order', key: orderKey(order.id), row: rowNumber(i), order })),
    // The simulated edit is a second version of the same row, so the first version stays citable.
    ...[...DELIVERIES, findDelivery(CHANGED_PO, true)].map((delivery): Source => ({
      kind: 'delivery',
      key: deliveryKey(delivery),
      row: rowNumber(DELIVERIES.findIndex((d) => d.poNumber === delivery.poNumber)),
      delivery,
    })),
    ...ASSETS.map((asset, i): Source => ({ kind: 'asset', key: assetKey(asset.tag), row: rowNumber(i), asset })),
    ...NOTES.map((note): Source => ({ kind: 'note', key: noteKey(note.id), note })),
    ...DOCUMENTS.flatMap((document) =>
      document.clauses.map((clause): Source => ({ kind: 'clause', key: clauseKey(document, clause), document, clause })),
    ),
  ].map((source) => [source.key, source]),
);

export function resolveSource(key: SourceKey): Source {
  const source = SOURCES.get(key);
  if (!source) throw new Error(`Unknown source ${key}`);
  return source;
}

export function sourceLabel(source: Source): string {
  switch (source.kind) {
    case 'order':
      return `${source.order.id}, Orders row ${source.row}`;
    case 'delivery':
      return `${source.delivery.poNumber}, Deliveries row ${source.row}${source.delivery.version ? ', after the change' : ''}`;
    case 'asset':
      return `${source.asset.tag}, Assets row ${source.row}`;
    case 'note':
      return `Field note ${source.note.id}`;
    case 'clause':
      return `${source.document.documentId} revision ${source.document.revision}, page ${source.clause.page}, clause ${source.clause.number}`;
  }
}

/** The same label, read from the key alone. Used where the record itself is on the server. */
export function labelFromKey(key: SourceKey): string {
  const row = /^(.+)@v\d+:(\w+):(\d+)$/.exec(key);
  if (row) return `${row[1]}, ${row[2]} row ${row[3]}`;
  const clause = /^(.+)@(\d+):p(\d+):c(\d+)$/.exec(key);
  if (clause) return `${clause[1]} revision ${clause[2]}, page ${clause[3]}, clause ${clause[4]}`;
  const note = /^(.+)@v\d+$/.exec(key);
  return note ? `Field note ${note[1]}` : key;
}

export type RevisionResult =
  | { status: 'none' }
  | { status: 'current'; revision: DocumentRevision }
  | { status: 'conflict'; revisions: DocumentRevision[] };

/**
 * The approved revision with the latest effective date on or before `asOf`.
 * Approved revisions that share that date but differ in text are a conflict, and none is picked.
 */
export function currentRevision(
  documentId: string,
  asOf: IsoDate,
  documents: readonly DocumentRevision[] = DOCUMENTS,
): RevisionResult {
  const eligible = documents.filter(
    (d) => d.documentId === documentId && d.approval === 'approved' && d.effective !== null && d.effective <= asOf,
  );
  const latest = eligible.map((d) => d.effective ?? '').sort().at(-1);
  const tied = eligible.filter((d) => d.effective === latest).sort((a, b) => a.revision - b.revision);
  const revision = tied.at(-1);
  if (!revision) return { status: 'none' };
  const texts = new Set(tied.map((d) => JSON.stringify(d.clauses.map((c) => [c.page, c.number, c.text]))));
  return texts.size > 1 ? { status: 'conflict', revisions: tied } : { status: 'current', revision };
}
