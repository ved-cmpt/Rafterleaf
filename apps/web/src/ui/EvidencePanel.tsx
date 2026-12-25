import type { ReactNode, Ref } from 'react';
import { ASSETS, DOCUMENTS, ORDERS, TODAY } from '../data/seed';
import type { Clause, DocumentRevision } from '../data/types';
import { formatDate, formatFullDate } from '../domain/dates';
import { currentRevision, resolveSource, rowNumber, sourceLabel, type RevisionResult, type Source, type SourceKey } from '../domain/evidence';
import { currentDeliveries, findDelivery } from '../domain/records';
import { useDemo } from './demo';
import { STATUS_LABEL } from './labels';

const blank = <span className="blank">blank</span>;
const date = (value: string | null) => (value ? formatDate(value) : blank);

interface Column<T> {
  label: string;
  cell: (row: T) => ReactNode;
}

/** The cited row with its neighbours, numbered as in the source sheet. */
function Sheet<T>({ file, rows, columns, cited }: { file: string; rows: readonly T[]; columns: Column<T>[]; cited: number }) {
  const nearby = rows.map((row, i) => ({ row, n: rowNumber(i) })).filter(({ n }) => Math.abs(n - cited) <= 2);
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
          {nearby.map(({ row, n }) => (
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
export function Paper({ document: doc, clause }: { document: DocumentRevision; clause: Clause }) {
  return (
    <article className="paper">
      <header>
        <span>{doc.documentId} {doc.title}</span>
        <span className="rev">Revision {doc.revision}</span>
      </header>
      <ol>
        {doc.clauses.filter((c) => c.page === clause.page).map((c) => (
          <li key={c.number} value={c.number}>
            {c === clause ? <mark>{c.text}</mark> : c.text}
          </li>
        ))}
      </ol>
      <footer>Page {clause.page} of {doc.pages}</footer>
    </article>
  );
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
      <Sheet
        file="Purchase orders, Deliveries sheet"
        rows={rows}
        cited={source.row}
        columns={[
          { label: 'PO', cell: (d) => d.poNumber },
          { label: 'Item', cell: (d) => d.item },
          { label: 'Required', cell: (d) => date(d.required) },
          { label: 'Expected', cell: (d) => date(d.expected) },
          { label: 'Received', cell: (d) => date(d.received) },
        ]}
      />
      {replaced && <p className="source-note">This is the row before the simulated change.</p>}
      {delivery.version && <p className="source-note">This is the row after the simulated change.</p>}
    </>
  );
}

function SourceView({ source }: { source: Source }) {
  switch (source.kind) {
    case 'delivery':
      return <DeliveryView source={source} />;
    case 'order':
      return (
        <Sheet
          file="Work orders, Orders sheet"
          rows={ORDERS}
          cited={source.row}
          columns={[
            { label: 'Order', cell: (o) => o.id },
            { label: 'Status', cell: (o) => STATUS_LABEL[o.status] },
            { label: 'PO', cell: (o) => o.poNumber ?? blank },
            { label: 'Equipment tag', cell: (o) => o.equipmentTag ?? blank },
          ]}
        />
      );
    case 'asset':
      return (
        <Sheet
          file="Asset register, Assets sheet"
          rows={ASSETS}
          cited={source.row}
          columns={[
            { label: 'Tag', cell: (a) => a.tag },
            { label: 'Zone', cell: (a) => a.zone },
            { label: 'Description', cell: (a) => a.description },
          ]}
        />
      );
    case 'note':
      return (
        <article className="paper">
          <header>
            <span>Field note {source.note.id}</span>
            <span>{formatFullDate(source.note.date)}</span>
          </header>
          <p><mark>{source.note.text}</mark></p>
        </article>
      );
    case 'clause':
      return <ClauseView source={source} />;
  }
}

export function EvidencePanel({ sources, selected, onSelect, onBack, headingRef, level: Heading = 'h2' }: {
  sources: SourceKey[];
  selected: SourceKey;
  onSelect: (key: SourceKey) => void;
  /** Present when a citation opened the panel, so focus can go back to it. */
  onBack: (() => void) | null;
  headingRef: Ref<HTMLHeadingElement>;
  level?: 'h2' | 'h3';
}) {
  const listed = sources.includes(selected) ? sources : [...sources, selected];
  return (
    <section
      className="evidence"
      aria-label="Evidence"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onBack?.();
      }}
    >
      <div className="evidence-head">
        <Heading ref={headingRef} tabIndex={-1}>{sourceLabel(resolveSource(selected))}</Heading>
        {onBack && <button type="button" className="link" onClick={onBack}>Back to where I was</button>}
      </div>
      <SourceView source={resolveSource(selected)} />
      <div className="source-list">
        <p>All sources</p>
        <ul>
          {listed.map((key) => (
            <li key={key}>
              <button type="button" className="link" aria-pressed={key === selected} onClick={() => onSelect(key)}>
                {sourceLabel(resolveSource(key))}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
