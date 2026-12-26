import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { SourceKey } from '../domain/evidence';
import type { Sourcing } from './Citation';
import { SourcePanel } from './SourcePanel';

const PHONE = '(max-width: 960px)';
const watchPhone = (changed: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};
const usePhone = () => useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches);

/** Main content with the source panel. Citations move focus to the record and back. */
export function WithSources({ sources, initial, level, drawer = false, children }: {
  sources: SourceKey[];
  initial: SourceKey;
  level?: 'h2' | 'h3';
  /** The panel slides over the page instead of standing beside the content. */
  drawer?: boolean;
  children: (sourcing: Sourcing) => ReactNode;
}) {
  const [selected, setSelected] = useState(initial);
  // A new object each time, so opening again from the same button still moves focus.
  const [from, setFrom] = useState<{ button: HTMLElement } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const phone = usePhone();

  useEffect(() => {
    if (!from) return;
    heading.current?.focus({ preventScroll: true });
    if (!window.matchMedia(PHONE).matches) heading.current?.scrollIntoView({ block: 'nearest' });
  }, [from]);

  const back = () => {
    // The content is inert behind an open sheet, so it has to be released before it can take focus.
    flushSync(() => setFrom(null));
    if (from?.button.isConnected) from.button.focus();
  };

  return (
    <div className={drawer ? undefined : 'split'}>
      <div className="stack" inert={from !== null && (phone || drawer)}>
        {children({
          // A drawer shows nothing until it is opened, so no button is marked before that.
          selected: drawer && !from ? '' : selected,
          open: (key, button) => {
            setSelected(key);
            setFrom({ button });
          },
        })}
      </div>
      <SourcePanel
        sources={sources}
        selected={selected}
        onSelect={setSelected}
        onBack={from && back}
        headingRef={heading}
        drawer={drawer}
        level={level}
      />
    </div>
  );
}
