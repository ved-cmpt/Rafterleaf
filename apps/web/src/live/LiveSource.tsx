import type { SourceKey } from '../domain/evidence';
import { formatFullDate } from '../domain/dates';
import { ASSET_SHEET, DELIVERY_SHEET, NotePaper, ORDER_SHEET, Paper, Sheet, type SheetKind } from '../ui/records';
import type { AssetOut, ClauseOut, DeliveryOut, DocumentOut, EvidenceOut, NoteOut, OrderOut, RevisionOut } from './api-types';
import { useLoad } from './live';
import { LoadStatus } from './Status';

function standing({ approval, effective, isCurrent }: RevisionOut, contested: boolean): string {
  if (approval === 'draft') return 'Draft, not approved';
  if (approval === 'withdrawn') return 'Withdrawn';
  const since = effective ? formatFullDate(effective) : 'no date';
  if (!isCurrent) return `Approved, with an effective date of ${since}`;
  return contested ? `Approved, in effect since ${since}` : `Current, in effect since ${since}`;
}

function Clause({ clause, document }: { clause: ClauseOut; document: DocumentOut }) {
  const contested = document.status === 'conflict';
  const cited = document.revisions.find((r) => r.revision === clause.revision);
  if (!cited) return null;
  return (
    <>
      <Paper document={{ ...clause, clauses: cited.clauses }} clause={clause} />
      <p className="source-note">{standing(cited, contested)}. {cited.notUsedBecause}</p>
      {document.revisions.filter((r) => r !== cited).map((r) => {
        const same = r.clauses.find((c) => c.number === clause.number);
        const use = !r.isCurrent ? 'was not used' : contested ? 'is also in effect' : 'is the one in use';
        return (
          <div key={r.revision} className="older">
            <p><strong>Revision {r.revision} {use}.</strong> {r.notUsedBecause ?? `${standing(r, contested)}.`}</p>
            {same && <p>Its clause {same.number} {r.isCurrent ? 'says' : 'said'}: <q>{same.text}</q></p>}
          </div>
        );
      })}
    </>
  );
}

/** The API returns the cited row only, so there are no neighbouring rows here. */
function Row<T>({ kind, row, source }: { kind: SheetKind<T>; row: T; source: SourceKey }) {
  const n = Number(source.split(':').at(-1));
  return <Sheet kind={kind} rows={[{ row, n }]} cited={n} />;
}

function Record({ evidence: { kind, record, key }, document }: { evidence: EvidenceOut; document: DocumentOut | null }) {
  // The API's schema does not tie `kind` to the record's shape, so it is done here.
  switch (kind) {
    case 'delivery':
      return <Row kind={DELIVERY_SHEET} row={record as DeliveryOut} source={key} />;
    case 'order':
      return <Row kind={ORDER_SHEET} row={record as OrderOut} source={key} />;
    case 'asset':
      return <Row kind={ASSET_SHEET} row={record as AssetOut} source={key} />;
    case 'note':
      return <NotePaper note={record as NoteOut} />;
    case 'clause':
      return document && <Clause clause={record as ClauseOut} document={document} />;
  }
}

/** A source read from the API when it is opened. */
export function LiveSource({ source }: { source: SourceKey }) {
  const load = useLoad(`evidence ${source}`, async (call, signal) => {
    const evidence = await call('GET /evidence/{source_key}', { params: { source_key: source }, signal });
    const document =
      evidence.kind === 'clause'
        ? await call('GET /documents/{document_id}', { params: { document_id: (evidence.record as ClauseOut).documentId }, signal })
        : null;
    return { evidence, document };
  });
  return (
    <>
      <LoadStatus load={load} />
      {load.data && <Record {...load.data} />}
    </>
  );
}
