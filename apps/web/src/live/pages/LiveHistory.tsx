import { Link } from 'react-router';
import { labelFromKey } from '../../domain/evidence';
import { formatInstant } from '../../domain/dates';
import { Page } from '../../ui/Page';
import type { EventOut } from '../api-types';
import { useLoad, useWorkspace } from '../live';
import { LoadStatus } from '../Status';

/** What was done, and the same thing as an attempt that was refused. */
const ACTION: Record<string, [done: string, attempt: string]> = {
  start_demo: ['started the workspace', 'start the workspace'],
  switch_persona: ['switched person', 'switch person'],
  start_follow_up: ['started a follow-up draft', 'start a follow-up draft'],
  confirm_tag: ['confirmed the equipment tag', 'confirm the equipment tag'],
  edit_request: ['saved the request', 'save the request'],
  edit_follow_up: ['edited the draft', 'edit the draft'],
  submit_follow_up: ['submitted', 'submit the follow-up'],
  revise_follow_up: ['started', 'start a new version'],
  approve_follow_up: ['approved', 'approve the follow-up'],
  return_follow_up: ['returned', 'return the follow-up'],
  decide_follow_up: ['decided on the follow-up', 'decide on the follow-up'],
  deliver_follow_up: ['passed on the follow-up', 'pass on the follow-up'],
  retry_delivery: ['asked for another delivery try', 'ask for another delivery try'],
};

function sentence({ action, result, version }: EventOut) {
  const [done, attempt] = ACTION[action] ?? [action.replaceAll('_', ' '), action.replaceAll('_', ' ')];
  if (result !== 'accepted') return `tried to ${attempt} and ${result === 'refused' ? 'was refused' : 'it failed'}`;
  return version ? `${done} version ${version}` : done;
}

async function everyPage(call: ReturnType<typeof useWorkspace>['call'], signal: AbortSignal) {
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
    <Page title="History" intro={`Saved in the database as it happens, and never edited. Times are on the simulated clock. ${scope}`}>
      <LoadStatus load={load} />
      {load.data && (
        <ol className="history">
          {load.data.map((e) => (
            <li key={e.sequence}>
              <time dateTime={e.at}>{formatInstant(e.at)}</time>
              <div>
                <p>
                  <strong>{e.actor}</strong> {sentence(e)}
                  {e.orderId && <> on <Link to={`/live/orders/${e.orderId}`}>{e.orderId}</Link></>}
                </p>
                {e.detail && <p className="sub">{labelFromKey(e.detail)}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Page>
  );
}
