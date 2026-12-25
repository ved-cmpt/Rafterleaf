import { ASSETS, DELIVERIES, DOCUMENTS, NOTES, ORDERS } from '../data/seed';
import type { Asset, Clause, Delivery, DocumentRevision, FieldNote, IsoDate, WorkOrder } from '../data/types';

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
export const deliveryKey = (po: string) =>
  `${po}@v1:Deliveries:${rowNumber(DELIVERIES.findIndex((d) => d.poNumber === po))}`;
export const assetKey = (tag: string) => `${tag}@v1:Assets:${rowNumber(ASSETS.findIndex((a) => a.tag === tag))}`;
export const noteKey = (id: string) => `${id}@v1`;
export const clauseKey = (doc: DocumentRevision, clause: Clause) =>
  `${doc.documentId}@${doc.revision}:p${clause.page}:c${clause.number}`;

const SOURCES: ReadonlyMap<SourceKey, Source> = new Map(
  [
    ...ORDERS.map((order, i): Source => ({ kind: 'order', key: orderKey(order.id), row: rowNumber(i), order })),
    ...DELIVERIES.map((delivery, i): Source => ({
      kind: 'delivery',
      key: deliveryKey(delivery.poNumber),
      row: rowNumber(i),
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
      return `${source.delivery.poNumber}, Deliveries row ${source.row}`;
    case 'asset':
      return `${source.asset.tag}, Assets row ${source.row}`;
    case 'note':
      return `Field note ${source.note.id}`;
    case 'clause':
      return `${source.document.documentId} revision ${source.document.revision}, page ${source.clause.page}, clause ${source.clause.number}`;
  }
}

/** The approved revision with the latest effective date on or before `asOf`. */
export function currentRevision(documentId: string, asOf: IsoDate): DocumentRevision | null {
  const eligible = DOCUMENTS.filter(
    (d) => d.documentId === documentId && d.approval === 'approved' && d.effective !== null && d.effective <= asOf,
  );
  return eligible.reduce<DocumentRevision | null>(
    (best, d) => (best === null || (d.effective ?? '') > (best.effective ?? '') ? d : best),
    null,
  );
}
