import { Chip } from './Chip';
import { Check, FileWarning, GitCompare, X } from './icons';

export interface OtherRevision {
  revision: number;
  state: 'current' | 'contested' | 'replaced' | 'draft' | 'withdrawn';
  since: string | null;
  /** Why it is not used, when a reason is known. */
  why: string | null;
  text: string | null;
}

const CHIP = {
  current: { tone: 'green', icon: Check, says: 'In use' },
  contested: { tone: 'red', icon: GitCompare, says: 'In effect, and disputed' },
  replaced: { tone: 'grey', icon: X, says: 'Not used' },
  draft: { tone: 'amber', icon: FileWarning, says: 'Draft, not approved' },
  withdrawn: { tone: 'grey', icon: X, says: 'Withdrawn' },
} as const;

const USE = { current: 'is the one in use', contested: 'is also in effect', replaced: 'is not used', draft: 'is only a draft', withdrawn: 'was withdrawn' };

/** Whether the cited revision counts, and what the other revisions say instead. */
export function Standing({ cited, others }: { cited: OtherRevision; others: OtherRevision[] }) {
  const { tone, icon, says } = CHIP[cited.state];
  const detail = cited.why ? `. ${cited.why}` : cited.since && (cited.state === 'current' || cited.state === 'contested') ? ` since ${cited.since}` : '';
  return (
    <div className="standing">
      <Chip tone={tone} icon={icon}>{cited.state === 'contested' ? `In effect${detail}, and disputed` : `${says}${detail}`}</Chip>
      {others.map((r) => (
        <p key={r.revision}>Revision {r.revision} {USE[r.state]}{r.text && <>: <q>{r.text}</q></>}</p>
      ))}
    </div>
  );
}
