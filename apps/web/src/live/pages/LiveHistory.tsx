import type { Tone } from '../../domain/brief';
import { labelFromKey } from '../../domain/evidence';
import { HistoryView } from '../../ui/HistoryView';
import { Check, CircleQuestion, CircleX, Clock, PenLine, RotateCcw, Send, Tag, TriangleAlert, Truck, UserRound, type Icon } from '../../ui/icons';
import { Page } from '../../ui/Page';
import type { EventOut } from '../api-types';
import { useLoad, useWorkspace, type Call } from '../live';
import { LoadStatus } from '../Status';

interface Kind {
  done: string;
  /** The same thing as an attempt that was refused. */
  attempt: string;
  tone: Tone;
  icon: Icon;
}

const KINDS: Record<string, Kind> = {
  start_demo: { done: 'started the workspace', attempt: 'start the workspace', tone: 'grey', icon: UserRound },
  switch_persona: { done: 'switched person', attempt: 'switch person', tone: 'grey', icon: UserRound },
  start_follow_up: { done: 'started a follow-up draft', attempt: 'start a follow-up draft', tone: 'grey', icon: PenLine },
  confirm_tag: { done: 'confirmed the equipment tag', attempt: 'confirm the equipment tag', tone: 'green', icon: Tag },
  edit_request: { done: 'saved the request', attempt: 'save the request', tone: 'grey', icon: PenLine },
  edit_follow_up: { done: 'edited the draft', attempt: 'edit the draft', tone: 'grey', icon: PenLine },
  submit_follow_up: { done: 'submitted', attempt: 'submit the follow-up', tone: 'blue', icon: Send },
  revise_follow_up: { done: 'started', attempt: 'start a new version', tone: 'grey', icon: PenLine },
  approve_follow_up: { done: 'approved', attempt: 'approve the follow-up', tone: 'green', icon: Check },
  return_follow_up: { done: 'returned', attempt: 'return the follow-up', tone: 'amber', icon: RotateCcw },
  decide_follow_up: { done: 'decided on the follow-up', attempt: 'decide on the follow-up', tone: 'blue', icon: CircleQuestion },
  deliver_follow_up: { done: 'passed on the follow-up', attempt: 'pass on the follow-up', tone: 'green', icon: Truck },
  retry_delivery: { done: 'asked for another delivery try', attempt: 'ask for another delivery try', tone: 'grey', icon: RotateCcw },
};

function lookOf({ action, result, version }: EventOut): { did: string; tone: Tone; icon: Icon } {
  const words = action.replaceAll('_', ' ');
  const { done, attempt, tone, icon } = KINDS[action] ?? { done: words, attempt: words, tone: 'grey', icon: Clock };
  if (result === 'refused') return { did: `tried to ${attempt} and was refused`, tone: 'red', icon: CircleX };
  if (result === 'failed') return { did: `tried to ${attempt} and it failed`, tone: 'red', icon: TriangleAlert };
  return { did: version ? `${done} version ${version}` : done, tone, icon };
}

async function everyPage(call: Call, signal: AbortSignal) {
  const items: EventOut[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: EventOut[]; nextCursor: string | null } = await call('GET /history', { query: { limit: 100, cursor }, signal });
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

export function LiveHistory() {
  const { session: { persona } } = useWorkspace();
  const load = useLoad('history', everyPage);
  const scope =
    persona.role === 'coordinator'
      ? `${persona.name} sees their own steps and every step on follow-ups they started.`
      : `${persona.name}, the ${persona.role}, sees every step in this workspace.`;
  return (
    <Page title="History" sub={`Every step is kept until the workspace ends, and cannot be edited. ${scope}`}>
      <LoadStatus load={load} />
      {load.data && (
        <HistoryView
          steps={load.data.map((e) => ({
            id: e.sequence,
            at: e.at,
            actor: e.actor,
            orderId: e.orderId,
            detail: e.detail && labelFromKey(e.detail),
            ...lookOf(e),
          }))}
        />
      )}
    </Page>
  );
}
