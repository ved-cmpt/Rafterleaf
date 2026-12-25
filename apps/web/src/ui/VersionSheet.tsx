import type { ReactNode } from 'react';
import { PROJECT } from '../data/seed';
import type { DraftVersion } from '../domain/workflow';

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
export function VersionSheet({ orderId, version }: { orderId: string; version: DraftVersion }) {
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

/** What changed between two submitted versions. */
export function Changes({ before, after }: { before: DraftVersion; after: DraftVersion }) {
  const fields = [
    ['Equipment tag', before.equipmentTag, after.equipmentTag],
    ['Request', before.request, after.request],
  ].filter(([, a, b]) => a !== b);
  return (
    <div className="changes">
      <h3>Changes since version {before.number}</h3>
      {fields.length === 0 && <p>Nothing changed.</p>}
      {fields.map(([label, a, b]) => (
        <div key={label}>
          <p><strong>{label}</strong></p>
          <p><span className="was">Before</span> <del>{a}</del></p>
          <p><span className="was">Now</span> <ins>{b}</ins></p>
        </div>
      ))}
    </div>
  );
}
