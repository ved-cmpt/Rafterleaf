import { useEffect, useRef } from 'react';

/** For a heading. The control that was used disappears when `value` changes, so focus moves here. */
export function useFocusOnChange(value: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  const last = useRef(value);
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    heading.current?.focus();
  }, [value]);
  return heading;
}
