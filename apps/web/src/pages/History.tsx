import { Link } from 'react-router';
import { formatInstant } from '../domain/dates';
import { useDemo } from '../ui/demo';
import { Page } from '../ui/Page';

export function History() {
  const { state } = useDemo();
  const records = Object.values(state.followUps).filter((f) => f.recordId);
  return (
    <Page title="History" intro="Every action in this session, on the simulated clock. It is kept in this tab only and clears when you reset or reload.">
      {records.length > 0 && (
        <p className="notice">
          Recorded follow-ups: {records.map((f) => `${f.recordId} for ${f.orderId}`).join(', ')}.
        </p>
      )}
      <ol className="history">
        {state.history.map((e) => (
          <li key={e.id}>
            <time dateTime={e.at}>{formatInstant(e.at)}</time>
            <div>
              <p>
                <strong>{e.actor}</strong> {e.action.charAt(0).toLowerCase() + e.action.slice(1)}
                {e.orderId && <> on <Link to={`/orders/${e.orderId}`}>{e.orderId}</Link></>}
              </p>
              {e.detail && <p className="sub">{e.detail}</p>}
            </div>
          </li>
        ))}
      </ol>
    </Page>
  );
}
