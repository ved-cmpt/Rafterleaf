import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { TIME_ZONE } from '../data/seed';
import type { Tone } from '../domain/brief';
import { useBase } from './base';
import type { Icon } from './icons';

export interface HistoryStep {
  id: number;
  at: string;
  actor: string;
  /** Follows the name, such as "approved version 1". */
  did: string;
  orderId: string | null;
  detail: string | null;
  tone: Tone;
  icon: Icon;
}

const clock = new Intl.DateTimeFormat('en-CA', { hour: 'numeric', minute: '2-digit', timeZone: TIME_ZONE });
const day = new Intl.DateTimeFormat('en-CA', { month: 'long', day: 'numeric', year: 'numeric', timeZone: TIME_ZONE });

/** Every step in order: who, what and when. */
export function HistoryView({ steps, children }: { steps: HistoryStep[]; children?: ReactNode }) {
  const base = useBase();
  const first = steps[0];
  return (
    <>
      {first && (
        <section className="card" aria-labelledby="history-day">
          <div className="card-head history-head">
            <h2 id="history-day">{day.format(Date.parse(first.at))}</h2>
            <span className="end quiet">Simulated clock</span>
          </div>
          <ol className="history-steps">
            {steps.map(({ id, at, actor, did, orderId, detail, tone, icon: IconOf }) => (
              <li key={id}>
                <i className={`tile ${tone}`}><IconOf /></i>
                <div>
                  <p>
                    <b>{actor}</b> {did}
                    {orderId && <> on <Link to={`${base}/orders/${orderId}`}>{orderId}</Link></>}
                  </p>
                  {detail && <p className="quiet">{detail}</p>}
                </div>
                <time dateTime={at}>{clock.format(Date.parse(at))}</time>
              </li>
            ))}
          </ol>
        </section>
      )}
      {children}
    </>
  );
}
