import { Link } from 'react-router';
import type { IsoDate } from '../data/types';
import type { Facts } from '../domain/brief';
import { daysBetween, formatDate, weekOf } from '../domain/dates';

export interface TimelineRow {
  orderId: string;
  item: string;
  required: IsoDate;
  expected: IsoDate | null;
  received: IsoDate | null;
}

export const timelineRows = (all: Facts[]): TimelineRow[] =>
  all.flatMap(({ order, delivery }) => (delivery ? [{ orderId: order.id, ...delivery }] : []));

const DAY_MS = 86_400_000;
const addDays = (date: IsoDate, n: number): IsoDate => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** Last week and this one. */
export function timelineSpan(today: IsoDate) {
  const { start, end } = weekOf(today);
  return { from: addDays(start, -7), to: end };
}

/** "May 10 to 23", or with both months when they differ. */
export const spanText = (from: IsoDate, to: IsoDate) =>
  `${formatDate(from)} to ${from.slice(0, 7) === to.slice(0, 7) ? Number(to.slice(8)) : formatDate(to)}`;

function describe({ required, expected, received }: TimelineRow): string {
  const needed = `Needed ${formatDate(required)}`;
  if (received) return `${needed}, received ${formatDate(received)}`;
  if (!expected) return `${needed}, no expected date`;
  return `${needed}, expected ${formatDate(expected)}${expected > required ? ', late' : ''}`;
}

/** Every purchase order on one two-week scale. Each row opens its work order. */
export function Timeline({ rows, today, base = '' }: { rows: TimelineRow[]; today: IsoDate; base?: string }) {
  const { from, to } = timelineSpan(today);
  const days = daysBetween(from, to) + 1;
  const list = Array.from({ length: days }, (_, i) => addDays(from, i));
  const share = (n: number) => `${(n / days) * 100}%`;
  const at = (date: IsoDate) => share(Math.min(Math.max(daysBetween(from, date) + 0.5, 0), days));

  return (
    <div className="timeline">
      <div className="timeline-days" aria-hidden="true">
        <ol>{list.map((d) => <li key={d} className={d === today ? 'today' : undefined}>{Number(d.slice(8))}</li>)}</ol>
      </div>
      <ul>
        {rows.map((row) => {
          const { orderId, item, required, expected, received } = row;
          const end = received ?? expected;
          const late = !received && end !== null && end > required;
          const [first, last] = end && end < required ? [end, required] : [required, end ?? required];
          const beyond = end !== null && end > to;
          return (
            <li key={orderId}>
              <Link className="timeline-row" to={`${base}/orders/${orderId}`}>
                <b>{item}</b>
                <span className="sr-only">{describe(row)}. Open {orderId}</span>
                <div className="track" aria-hidden="true">
                  <i className="now" style={{ left: at(today) }} />
                  {first !== last && (
                    <i
                      className={late ? 'bar late' : 'bar'}
                      style={{ left: at(first), width: `calc(${at(last)} - ${at(first)})` }}
                    />
                  )}
                  <i className="dot needed" style={{ left: at(required) }} />
                  {end && !beyond && <i className={`dot ${received ? 'received' : late ? 'late' : 'expected'}`} style={{ left: at(end) }} />}
                  {beyond && <span className={`tag beyond ${late ? 'red' : 'grey'}`}>{formatDate(end)}</span>}
                  {!end && <span className="tag amber" style={{ left: at(required) }}>No date</span>}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      <ul className="legend" aria-hidden="true">
        {(['needed', 'received', 'expected', 'late'] as const).map((key) => (
          <li key={key}><i className={`key ${key}`} />{key.charAt(0).toUpperCase() + key.slice(1)}</li>
        ))}
      </ul>
    </div>
  );
}
