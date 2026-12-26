import { useEffect, useState } from 'react';
import { CircleCheckBig } from './icons';

const SHOWN_MS = 4_000;

/** Says what a step did. Screen readers get the words from a region that is always there. */
export function Toast({ text, of }: { text: string | null; of: unknown }) {
  const [gone, setGone] = useState(of);
  useEffect(() => {
    const timer = setTimeout(() => setGone(of), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [of]);
  return (
    <>
      <p className="sr-only" role="status">{text}</p>
      {text && gone !== of && <div className="toast" aria-hidden="true"><p><CircleCheckBig />{text}</p></div>}
    </>
  );
}
