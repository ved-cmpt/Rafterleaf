import type { ReactNode, Ref } from 'react';
import { ASSETS, DELIVERIES, DOCUMENTS, ORDERS, TODAY } from '../data/seed';
import type { DocumentRevision } from '../data/types';
import { formatDate, formatFullDate } from '../domain/dates';
import { currentRevision, resolveSource, rowNumber, sourceLabel, type Source, type SourceKey } from '../domain/evidence';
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
      <table className="sheet">
        <caption>{file}</caption>
        <thead>
          <tr>
            <th scope="col">Row</th>
            {columns.map((c) => <th scope="col" key={c.label}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {nearby.map(({ row, n }) => (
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

function revisionStatus(doc: DocumentRevision, current: DocumentRevision | null): string {
  if (doc.approval === 'draft') return 'Draft, not approved';
  const since = doc.effective ? formatFullDate(doc.effective) : 'no date';
  if (doc === current) return `Current, in effect since ${since}`;
  return `Superseded, was in effect from ${since}`;
}

function ClauseView({ source }: { source: Extract<Source, { kind: 'clause' }> }) {
  const { document: doc, clause } = source;
  const current = currentRevision(doc.documentId, TODAY);
  const older = DOCUMENTS.filter((d) => d.documentId === doc.documentId && d !== doc);
  return (
    <>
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
      <p className="source-note">{revisionStatus(doc, current)}.</p>
      {older.map((d) => {
        const before = d.clauses.find((c) => c.number === clause.number);
        return (
          <div key={d.revision} className="older">
            <p><strong>Revision {d.revision} was not used.</strong> {revisionStatus(d, current)}.</p>
            {before && <p>Its clause {before.number} said: <q>{before.text}</q></p>}
          </div>
        );
      })}
    </>
  );
}

function SourceView({ source }: { source: Source }) {
  switch (source.kind) {
    case 'delivery':
      return (
        <Sheet
          file="Purchase orders, Deliveries sheet"
          rows={DELIVERIES}
          cited={source.row}
          columns={[
            { label: 'PO', cell: (d) => d.poNumber },
            { label: 'Item', cell: (d) => d.item },
            { label: 'Required', cell: (d) => date(d.required) },
            { label: 'Expected', cell: (d) => date(d.expected) },
            { label: 'Received', cell: (d) => date(d.received) },
          ]}
        />
      );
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
