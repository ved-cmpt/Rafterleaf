import type { ReactNode } from 'react';
import type { Tone } from '../domain/brief';
import type { Icon } from './icons';

export interface Status {
  tone: Tone;
  label: string;
  icon: Icon;
}

/** A status as a colour, an icon and one or two words. */
export function Chip({ tone, icon: IconOf, children }: { tone: Tone; icon?: Icon; children: ReactNode }) {
  return <span className={`chip ${tone}`}>{IconOf && <IconOf />}{children}</span>;
}

export const StatusChip = ({ status: { tone, label, icon } }: { status: Status }) => <Chip tone={tone} icon={icon}>{label}</Chip>;

export function Tile({ tone, icon: IconOf, mid = false }: { tone: Tone; icon: Icon; mid?: boolean }) {
  return <i className={`tile ${tone}${mid ? ' mid' : ''}`}><IconOf /></i>;
}

/** A refusal, a failure or something to know first. Give role="alert" when it answers an action. */
export function Callout({ tone, icon: IconOf, role, children }: { tone: Tone; icon: Icon; role?: 'alert' | 'status'; children: ReactNode }) {
  return <div className={`callout ${tone}`} role={role}><IconOf /><div>{children}</div></div>;
}
