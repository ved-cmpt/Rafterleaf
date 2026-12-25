import type { DeliveryStatus, FollowUpOut } from './api-types';

const MEANING: Record<DeliveryStatus['status'], string> = {
  not_connected:
    'The approval is saved in the database, but it goes no further. The separate service that would receive it is only used in tests and is not connected to this server.',
  pending: 'The follow-up is being passed to the delivery service.',
  delivered: 'The delivery service confirmed that it has the follow-up.',
  failed: 'The delivery service did not accept the follow-up.',
};

/** What an approval did, including where it stopped. */
export function DeliveryNote({ followUp: { recordId, delivery } }: { followUp: FollowUpOut }) {
  return (
    <>
      <p>Follow-up <strong>{recordId}</strong> is recorded in your workspace. Nobody was contacted and no work was authorized.</p>
      {delivery && <p>Delivery status: <code>{delivery.status}</code>. {MEANING[delivery.status]}</p>}
    </>
  );
}
