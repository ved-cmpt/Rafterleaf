import { TIME_ZONE } from '../data/seed';
import type { IsoDate } from '../data/types';

const DAY_MS = 86_400_000;
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

const utc = (date: IsoDate) => Date.parse(`${date}T00:00:00Z`);

/** Calendar days from `from` to `to`. Positive when `to` is later. */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((utc(to) - utc(from)) / DAY_MS);
}

const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Monday to Sunday of the week that contains `date`. */
export function weekOf(date: IsoDate): { start: IsoDate; end: IsoDate } {
  const daysSinceMonday = (new Date(utc(date)).getUTCDay() + 6) % 7;
  const monday = utc(date) - daysSinceMonday * DAY_MS;
  return { start: isoDate(monday), end: isoDate(monday + 6 * DAY_MS) };
}

const shortDate = new Intl.DateTimeFormat('en-CA', { month: 'long', day: 'numeric', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('en-CA', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const clock = new Intl.DateTimeFormat('en-CA', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: TIME_ZONE,
});

export const formatDate = (date: IsoDate) => shortDate.format(utc(date));
export const formatFullDate = (date: IsoDate) => fullDate.format(utc(date));
export const formatInstant = (instant: string) => clock.format(Date.parse(instant));

/** "four days", "one day", "12 days". */
export function dayCount(days: number): string {
  const n = Math.abs(days);
  return `${WORDS[n] ?? String(n)} ${n === 1 ? 'day' : 'days'}`;
}
