import { CHANGED_PO } from '../domain/records';
import { Callout } from './Chip';
import { useDemo } from './demo';
import { Flask } from './icons';

/** Shown on every demo page whose numbers include the simulated change. */
export function DateChangeNote({ page }: { page: 'overview' | 'report' }) {
  if (!useDemo().state.dateChanged) return null;
  return <Callout tone="amber" icon={Flask}><p>This {page} includes the simulated {CHANGED_PO} date change.</p></Callout>;
}
