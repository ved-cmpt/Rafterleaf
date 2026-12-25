import { ASSETS, DOCUMENTS, ORDERS, TODAY } from '../data/seed';
import type { DocumentRevision } from '../data/types';
import { formatFullDate } from '../domain/dates';
import { currentRevision, resolveSource, rowNumber, type RevisionResult, type Source, type SourceKey } from '../domain/evidence';
import { currentDeliveries, findDelivery } from '../domain/records';
import { useDemo } from './demo';
import { ASSET_SHEET, DELIVERY_SHEET, NotePaper, ORDER_SHEET, Paper, Sheet, type SheetKind } from './records';

/** The cited row with its neighbours. */
function Nearby<T>({ kind, rows, cited }: { kind: SheetKind<T>; rows: readonly T[]; cited: number }) {
  const nearby = rows.map((row, i) => ({ row, n: rowNumber(i) })).filter(({ n }) => Math.abs(n - cited) <= 2);
  return <Sheet kind={kind} rows={nearby} cited={cited} />;
}

const revisionsInEffect = (result: RevisionResult) =>
  result.status === 'conflict' ? result.revisions : result.status === 'current' ? [result.revision] : [];

function revisionStatus(doc: DocumentRevision, result: RevisionResult): string {
  if (doc.approval === 'draft') return 'Draft, not approved';
  if (doc.approval === 'withdrawn') return 'Withdrawn';
  const since = doc.effective ? formatFullDate(doc.effective) : 'no date';
  if (!revisionsInEffect(result).includes(doc)) return `Superseded, was in effect from ${since}`;
  return result.status === 'conflict' ? `Approved, in effect since ${since}` : `Current, in effect since ${since}`;
}

function ClauseView({ source }: { source: Extract<Source, { kind: 'clause' }> }) {
  const { document: doc, clause } = source;
  const result = currentRevision(doc.documentId, TODAY);
  const inEffect = revisionsInEffect(result);
  const others = DOCUMENTS.filter((d) => d.documentId === doc.documentId && d !== doc);
  const use = (d: DocumentRevision) => {
    if (!inEffect.includes(d)) return 'was not used';
    return result.status === 'conflict' ? 'is also in effect' : 'is the one in use';
  };
  return (
    <>
      <Paper document={doc} clause={clause} />
      <p className="source-note">{revisionStatus(doc, result)}.</p>
      {others.map((d) => {
        const same = d.clauses.find((c) => c.number === clause.number);
        return (
          <div key={d.revision} className="older">
            <p><strong>Revision {d.revision} {use(d)}.</strong> {revisionStatus(d, result)}.</p>
            {same && <p>Its clause {same.number} {inEffect.includes(d) ? 'says' : 'said'}: <q>{same.text}</q></p>}
          </div>
        );
      })}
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
      {replaced && <p className="source-note">This is the row before the simulated change.</p>}
      {delivery.version && <p className="source-note">This is the row after the simulated change.</p>}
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
