import { useEffect, useRef, type ReactNode } from 'react';
import { PRODUCT_NAME } from '../product';

let firstPage = true;

/** Sets the document title and moves focus to the heading after in-app navigation. */
export function Page({ title, heading, intro, children }: {
  title: string;
  heading?: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} · ${PRODUCT_NAME}`;
    if (firstPage) {
      firstPage = false;
      return;
    }
    window.scrollTo(0, 0);
    ref.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <>
      <header className="page-head">
        <h1 ref={ref} tabIndex={-1}>{heading ?? title}</h1>
        {intro && <p className="intro">{intro}</p>}
      </header>
      {children}
    </>
  );
}
