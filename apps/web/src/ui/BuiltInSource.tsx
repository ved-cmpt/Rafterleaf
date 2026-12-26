import { ASSETS, DOCUMENTS, ORDERS, TODAY } from '../data/seed';
import type { DocumentRevision } from '../data/types';
import { formatFullDate } from '../domain/dates';
import { currentRevision, resolveSource, rowNumber, type Source, type SourceKey } from '../domain/evidence';
import { currentDeliveries, findDelivery } from '../domain/records';
import { useDemo } from './demo';
import { ASSET_SHEET, DELIVERY_SHEET, NotePaper, ORDER_SHEET, Paper, Sheet, type SheetKind } from './records';
import { Standing, type OtherRevision } from './Standing';

/** The cited row with its neighbours. */
function Nearby<T>({ kind, rows, cited }: { kind: SheetKind<T>; rows: readonly T[]; cited: number }) {
  const nearby = rows.map((row, i) => ({ row, n: rowNumber(i) })).filter(({ n }) => n >= cited - 2 && n <= cited + 1);
  return <Sheet kind={kind} rows={nearby} cited={cited} />;
}

function ClauseView({ source }: { source: Extract<Source, { kind: 'clause' }> }) {
  const { document: doc, clause } = source;
  const result = currentRevision(doc.documentId, TODAY);
  const used = result.status === 'conflict' ? result.revisions : result.status === 'current' ? [result.revision] : [];
  const replacement = result.status === 'current' ? result.revision : null;
  const stateOf = (d: DocumentRevision): OtherRevision => ({
    revision: d.revision,
    state: used.includes(d) ? (result.status === 'conflict' ? 'contested' : 'current') : d.approval === 'approved' ? 'replaced' : d.approval,
    since: d.effective && formatFullDate(d.effective),
    why: !used.includes(d) && d.approval === 'approved' && replacement?.effective
      ? `Revision ${replacement.revision} replaced it on ${formatFullDate(replacement.effective)}`
      : null,
    text: d.clauses.find((c) => c.number === clause.number)?.text ?? null,
  });
  const others = DOCUMENTS.filter((d) => d.documentId === doc.documentId && d !== doc);
  return (
    <>
      <Paper document={doc} clause={clause} />
      <Standing cited={stateOf(doc)} others={others.map(stateOf)} />
    </>
  );
}

function DeliveryView({ source }: { source: Extract<Source, { kind: 'delivery' }> }) {
  const { dateChanged } = useDemo().state;
  const { delivery } = source;
  const rows = currentDeliveries(dateChanged).map((d) => (d.poNumber === delivery.poNumber ? delivery : d));
  const replaced = dateChanged && delivery !== findDelivery(delivery.poNumber, true);
  return (
    <>
      <Nearby kind={DELIVERY_SHEET} rows={rows} cited={source.row} />
      {(replaced || delivery.version) && (
        <div className="standing"><p>This is the row {replaced ? 'before' : 'after'} the simulated change.</p></div>
      )}
    </>
  );
}

/** A source from the records that ship with the site. */
export function BuiltInSource({ source: key }: { source: SourceKey }) {
  const source = resolveSource(key);
  switch (source.kind) {
    case 'delivery':
      return <DeliveryView source={source} />;
    case 'order':
      return <Nearby kind={ORDER_SHEET} rows={ORDERS} cited={source.row} />;
    case 'asset':
      return <Nearby kind={ASSET_SHEET} rows={ASSETS} cited={source.row} />;
    case 'note':
      return <NotePaper note={source.note} />;
    case 'clause':
      return <ClauseView source={source} />;
  }
}
