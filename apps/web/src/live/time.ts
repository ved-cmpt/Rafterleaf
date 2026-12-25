import { useEffect, useState } from 'react';

/** The current time, updated while the component is shown. */
export function useNow(everyMs: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/** "in 2 hours", "in 45 minutes". */
export function expiresIn(expiresAt: string, now: number): string {
  const minutes = Math.round((Date.parse(expiresAt) - now) / 60_000);
  if (minutes >= 90) return `in ${Math.round(minutes / 60)} hours`;
  if (minutes >= 2) return `in ${minutes} minutes`;
  return 'in about a minute';
}
