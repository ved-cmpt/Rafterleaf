import type { ReactNode } from 'react';
import { PROJECT } from '../data/seed';
import { recordChanges, type DraftVersion, type RecordChange } from '../domain/workflow';

export function Fields({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="fields">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A submitted version, read-only. */
export function VersionSheet({ orderId, version }: { orderId: string; version: Pick<DraftVersion, 'poNumber' | 'equipmentTag' | 'issue' | 'request'> }) {
  return (
    <Fields
      rows={[
        ['Project', PROJECT.name],
        ['Work order', orderId],
        ['Purchase order', version.poNumber],
        ['Equipment tag', version.equipmentTag],
        ['Issue', version.issue],
        ['Request', version.request],
      ]}
    />
  );
}

type Compared = Pick<DraftVersion, 'number' | 'equipmentTag' | 'issue' | 'request'>;

/** What changed between a submitted version and a later one, or the draft being written. */
export function Changes({ before, after, heading }: { before: Compared; after: Compared; heading?: string }) {
  const fields = [
    ['Equipment tag', before.equipmentTag, after.equipmentTag],
    ['Issue', before.issue, after.issue],
    ['Request', before.request, after.request],
  ].filter(([, a, b]) => a !== b);
  return (
    <div className="changes">
      <h3>{heading ?? `Changes since version ${before.number}`}</h3>
      {fields.length === 0 && <p>Nothing changed yet.</p>}
      {fields.map(([label, a, b]) => (
        <div key={label}>
          <p><strong>{label}</strong></p>
          <p><span className="was">Before</span> <del>{a}</del></p>
          <p><span className="was">Now</span> <ins>{b || 'Empty'}</ins></p>
        </div>
      ))}
    </div>
  );
}

/** The purchase order values a version was written from, beside the values now. */
export function RecordChanges({ version, dateChanged }: { version: DraftVersion; dateChanged: boolean }) {
  return (
    <WasNow
      caption={`${version.poNumber} changed after version ${version.number} was submitted (simulated)`}
      field="Date"
      version={version.number}
      changes={recordChanges(version, dateChanged)}
    />
  );
}

export function WasNow({ caption, field, version, changes }: { caption: string; field: string; version: number; changes: RecordChange[] }) {
  if (changes.length === 0) return null;
  return (
    <table className="was-now">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">{field}</th>
          <th scope="col">In version {version}</th>
          <th scope="col">Now</th>
        </tr>
      </thead>
      <tbody>
        {changes.map((c) => (
          <tr key={c.label}>
            <th scope="row">{c.label}</th>
            <td>{c.was}</td>
            <td><strong>{c.now}</strong></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
