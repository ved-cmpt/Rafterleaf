import type { CSSProperties } from 'react';
import type { IsoDate } from '../data/types';
import type { Facts } from '../domain/brief';
import { formatDate } from '../domain/dates';
import { trackOf, type TrackPoint } from './track';

/** A little more than a label needs at the larger of its two text sizes. */
const PX_PER_LETTER = 8;
const widthOf = ({ names }: TrackPoint) => Math.max(...names.map((n) => n.length), 6) * PX_PER_LETTER;

/**
 * Labels take turns above and below the line, so only two can meet on one side. The second one
 * keeps its distance from the first, and moves the first aside only as far as the line begins.
 */
function labelLeft(points: TrackPoint[], i: number): string {
  const point = points[i];
  const [before, after] = [points[i - 2], points[i + 2]];
  if (!point) return '0';
  const apart = (a: TrackPoint, b: TrackPoint) => `${(widthOf(a) + widthOf(b)) / 2 + PX_PER_LETTER}px`;
  if (before) return `max(${point.at}%, ${apart(before, point)})`;
  if (after) return `min(${point.at}%, max(${after.at}%, ${apart(point, after)}) - ${apart(point, after)})`;
  return `${point.at}%`;
}

/** Needed, today, work planned and the delivery on one line. Nothing for an order without a delivery. */
export function DateTrack({ facts, today }: { facts: Pick<Facts, 'order' | 'delivery'>; today: IsoDate }) {
  const track = trackOf(facts, today);
  if (!track) return null;
  const { points, gap, text } = track;
  const lines = (side: number) => Math.max(0, ...points.filter((_, i) => i % 2 === side).map((p) => p.names.length + 1));
  const known = points.filter((p) => p.date).at(-1)?.at ?? 0;
  return (
    <div className="order-track" role="img" aria-label={text} style={{ '--above': lines(0), '--below': lines(1) } as CSSProperties}>
      <i className="order-track-line" style={{ right: `${100 - known}%` }} />
      {known < 100 && points.some((p) => !p.date) && <i className="order-track-unknown" style={{ left: `${known}%` }} />}
      {gap && <i className={`order-track-gap ${gap.mark}`} style={{ left: `${gap.from}%`, right: `${100 - gap.to}%` }} />}
      {points.map((point, i) => (
        <div key={point.date ?? 'none'} className={`order-track-point ${point.mark}`}>
          <i style={{ left: `${point.at}%` }} />
          <span className={i % 2 ? 'below' : 'above'} style={{ left: labelLeft(points, i) }}>
            {point.names.map((name) => <b key={name}>{name}</b>)}
            {point.date ? formatDate(point.date) : 'No date'}
          </span>
        </div>
      ))}
    </div>
  );
}
