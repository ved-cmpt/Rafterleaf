import { Link } from 'react-router';
import { useDemo } from '../ui/demo';
import { Page } from '../ui/Page';

/* Placeholder with just enough decisions for the order page to have something to show. */
export function Review() {
  const { state, act } = useDemo();
  return (
    <Page title="Review">
      {Object.values(state.followUps).map(({ orderId, versions, state: stage }) => (
        <section key={orderId} className="card pad act">
          <button className="btn" onClick={() => act({ type: 'change_date' })}>Move PO-318 from May 21 to May 26</button>
          <button className="btn" onClick={() => act({ type: 'approve', orderId, version: versions.length, loseReply: true })}>Approve, reply lost</button>
          <button className="btn" onClick={() => act({ type: 'return', orderId, version: versions.length, reason: 'Ask which carrier has the kit.' })}>Send back</button>
          <button className="btn primary" onClick={() => act({ type: 'approve', orderId, version: versions.length, loseReply: false })}>Approve</button>
          <Link to={`/orders/${orderId}`}>Open {orderId}</Link> {stage}
        </section>
      ))}
    </Page>
  );
}
