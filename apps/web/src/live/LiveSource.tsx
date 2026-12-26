import type { SourceKey } from '../domain/evidence';
import { formatFullDate } from '../domain/dates';
import { ASSET_SHEET, DELIVERY_SHEET, NotePaper, ORDER_SHEET, Paper, Sheet, type SheetKind } from '../ui/records';
import { Standing, type OtherRevision } from '../ui/Standing';
import type { AssetOut, ClauseOut, DeliveryOut, DocumentOut, EvidenceOut, NoteOut, OrderOut } from './api-types';
import { useLoad } from './live';
import { LoadStatus } from './Status';

function Clause({ clause, document }: { clause: ClauseOut; document: DocumentOut }) {
  const contested = document.status === 'conflict';
  const states = document.revisions.map((r): OtherRevision => ({
    revision: r.revision,
    state: r.isCurrent ? (contested ? 'contested' : 'current') : r.approval === 'approved' ? 'replaced' : r.approval,
    since: r.effective && formatFullDate(r.effective),
    // Only a replaced revision needs a reason. A draft already says what it is.
    why: !r.isCurrent && r.approval === 'approved' ? (r.notUsedBecause?.replace(/\.$/, '') ?? null) : null,
    text: r.clauses.find((c) => c.number === clause.number)?.text ?? null,
  }));
  const cited = states.find((r) => r.revision === clause.revision);
  const page = document.revisions.find((r) => r.revision === clause.revision);
  if (!cited || !page) return null;
  return (
    <>
      <Paper document={{ ...clause, clauses: page.clauses }} clause={clause} />
      <Standing cited={cited} others={states.filter((r) => r !== cited)} />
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
