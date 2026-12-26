import type { IsoDate } from '../data/types';
import type { Facts } from '../domain/brief';
import { dayCount, daysBetween, formatDate } from '../domain/dates';

export type Mark = 'needed' | 'today' | 'planned' | 'late' | 'expected' | 'received' | 'unknown';

export interface TrackPoint {
  /** What falls on this day, in the order the names are read. */
  names: string[];
  /** Null for the end of the scale when no record gives a date. */
  date: IsoDate | null;
  mark: Mark;
  /** Percent of the scale. */
  at: number;
}

export interface Track {
  points: TrackPoint[];
  /** From the needed date to the expected or received one. */
  gap: { from: number; to: number; mark: 'late' | 'late_received' | 'early' } | null;
  /** The same in words. */
  text: string;
}

/** Where the known dates end when the delivery has none. The rest of the line is not to scale. */
const KNOWN_PART = 70;

/** The dates of one delivery beside today and the planned work, on a linear scale. */
export function trackOf({ order, delivery }: Pick<Facts, 'order' | 'delivery'>, today: IsoDate): Track | null {
  if (!delivery) return null;
  const { required, expected, received } = delivery;
  const end = received ?? expected;
  const late = end !== null && end > required;

  const dates: { name: string; date: IsoDate; mark: Mark }[] = [
    { name: 'Needed', date: required, mark: 'needed' },
    { name: 'Today', date: today, mark: 'today' },
    { name: 'Work planned', date: order.planned, mark: 'planned' },
  ];
  if (end) dates.push(received ? { name: 'Received', date: end, mark: 'received' } : { name: 'Expected', date: end, mark: late ? 'late' : 'expected' });

  const days = [...new Set(dates.map((d) => d.date))].sort();
  const first = days[0] ?? today;
  const span = daysBetween(first, days.at(-1) ?? today);
  const width = end ? 100 : KNOWN_PART;
  const at = (date: IsoDate) => (span === 0 ? width / 2 : (daysBetween(first, date) / span) * width);

  // The delivery decides the colour of a shared day, and today gives way to the other dates.
  const rank: Mark[] = ['late', 'expected', 'received', 'needed', 'planned', 'today'];
  const points: TrackPoint[] = days.map((date) => {
    const here = dates.filter((d) => d.date === date);
    const mark = rank.find((m) => here.some((d) => d.mark === m)) ?? 'today';
    return { names: here.map((d) => d.name), date, mark, at: at(date) };
  });

  const said = points.map(({ names, date }) => `${names.map((n, i) => (i ? n.toLowerCase() : n)).join(' and ')} ${formatDate(date ?? today)}`);
  const difference = end ? daysBetween(required, end) : 0;
  const outcome = end ? (difference ? `${dayCount(difference)} ${late ? 'late' : 'early'}` : '') : 'No expected date';
  if (!end) points.push({ names: ['Expected'], date: null, mark: 'unknown', at: 100 });

  return {
    points,
    gap: end && difference
      ? { from: at(late ? required : end), to: at(late ? end : required), mark: late ? (received ? 'late_received' : 'late') : 'early' }
      : null,
    text: `${[...said, ...(outcome ? [`${outcome.charAt(0).toUpperCase()}${outcome.slice(1)}`] : [])].join('. ')}.`,
  };
}
