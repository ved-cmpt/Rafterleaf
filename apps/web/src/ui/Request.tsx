import type { ReactNode } from 'react';
import { recordChanges, type DraftVersion, type RecordChange } from '../domain/workflow';

/** The request to receiving. `children` is the text, or the box to write it in. */
export function RequestBox({ facts, children }: { facts: [label: string, value: ReactNode][]; children: ReactNode }) {
  return (
    <div className="request">
      <dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {children}
    </div>
  );
}

type Compared = Pick<DraftVersion, 'number' | 'equipmentTag' | 'issue' | 'request'>;

/** What changed between a submitted version and a later one, or the draft being written. */
export function Changes({ before, after }: { before: Compared; after: Compared }) {
  const fields = [
    ['Equipment tag', before.equipmentTag, after.equipmentTag],
    ['Problem', before.issue, after.issue],
    ['Request', before.request, after.request],
  ].filter(([, a, b]) => a !== b);
  return (
    <div className="changes">
      <h3>Changes since version {before.number}</h3>
      {fields.length === 0 && <p className="quiet">Nothing changed yet.</p>}
      <dl>
        {fields.map(([label, a, b]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd><del><span className="sr-only">Before: </span>{a}</del><ins><span className="sr-only">Now: </span>{b || 'Empty'}</ins></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Record values a version was written from, beside the values now. */
export function WasNow({ caption, field, version, changes }: { caption: string; field: string; version: number; changes: RecordChange[] }) {
  if (changes.length === 0) return null;
  return (
    <table className="was-now">
      <caption>{caption}</caption>
      <thead>
        <tr><th scope="col">{field}</th><th scope="col">In version {version}</th><th scope="col">Now</th></tr>
      </thead>
      <tbody>
        {changes.map((c) => <tr key={c.label}><th scope="row">{c.label}</th><td>{c.was}</td><td><strong>{c.now}</strong></td></tr>)}
      </tbody>
    </table>
  );
}

/** The same for the simulated date change in the built-in demo. */
export function RecordChanges({ version, dateChanged }: { version: DraftVersion; dateChanged: boolean }) {
  return (
    <WasNow
      caption={`${version.poNumber} changed after version ${version.number} was sent (simulated)`}
      field="Date"
      version={version.number}
      changes={recordChanges(version, dateChanged)}
    />
  );
}

/** What a request asks for, from the problem it was written about. */
export const askOf = (issue: string) => (/^no expected/i.test(issue) ? 'for a delivery date' : 'to confirm a delivery');
