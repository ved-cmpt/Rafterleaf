import { useNavigate } from 'react-router';
import { PEOPLE } from '../data/seed';
import type { Facts } from '../domain/brief';
import { latestVersion, recordChanges } from '../domain/workflow';
import type { Sourcing } from './Citation';
import { useDemo } from './demo';
import { FollowUpCard, Refusal } from './FollowUpCard';
import { RecordChanges } from './Request';

/** The follow-up in the built-in demo, where every step is applied at once. */
export function DemoFollowUp({ facts, issue, sourcing }: { facts: Facts; issue: string; sourcing: Sourcing }) {
  const { state, act } = useDemo();
  const navigate = useNavigate();
  const orderId = facts.order.id;
  const followUp = state.followUps[orderId];
  const version = followUp && latestVersion(followUp);
  const changed = version && followUp.state !== 'approved' && recordChanges(version, state.dateChanged).length > 0;
  const decision = followUp?.decisions.at(-1);
  const { coordinator, supervisor } = PEOPLE;
  const step = (type: 'start' | 'submit' | 'revise') => () => act({ type, orderId });
  return (
    <FollowUpCard
      facts={facts}
      issue={issue}
      followUp={followUp ? { ...followUp, returned: decision ? { by: supervisor.name, reason: decision.reason } : null } : null}
      text={followUp?.request ?? ''}
      me={PEOPLE[state.role]}
      coordinator={coordinator.name}
      supervisor={supervisor.name}
      sourcing={sourcing}
      historyPath="/history"
      actions={{
        confirm: (tag) => {
          if (!followUp) act({ type: 'start', orderId });
          act({ type: 'confirm_tag', orderId, tag });
        },
        start: step('start'),
        write: (request) => act({ type: 'edit_request', orderId, request }),
        submit: step('submit'),
        revise: step('revise'),
        review: () => {
          act({ type: 'switch_role', role: 'supervisor' });
          void navigate(`/review?order=${facts.order.id}`);
        },
        takeOver: () => act({ type: 'switch_role', role: 'coordinator' }),
      }}
      problem={state.error && <Refusal>{state.error}</Refusal>}
      recordChanges={changed && <RecordChanges version={version} dateChanged={state.dateChanged} />}
      approvedNote={<p>Recorded in this demo only. Nobody was contacted and no work was authorized.</p>}
    />
  );
}
