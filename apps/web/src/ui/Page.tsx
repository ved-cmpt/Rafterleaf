import { use, useEffect, useRef, type ReactNode } from 'react';
import { PRODUCT_NAME } from '../product';
import { StillContext } from './still';

let firstPage = true;

/** The landing page has its own heading, so it says here that the next page is not the first. */
export const leaveFirstPage = () => {
  firstPage = false;
};

/** The page heading. Sets the document title, and takes focus when a page opens inside the app. */
export function Page({ title, heading, sub, crumb, chip, actions, children }: {
  title: string;
  heading?: ReactNode;
  sub?: ReactNode;
  crumb?: ReactNode;
  chip?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const still = use(StillContext);
  useEffect(() => {
    if (!still) document.title = `${title} · ${PRODUCT_NAME}`;
  }, [title, still]);
  useEffect(() => {
    if (still) return;
    if (firstPage) {
      firstPage = false;
      return;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    ref.current?.focus({ preventScroll: true });
  }, [still]);

  return (
    <>
      {crumb && <nav className="crumb" aria-label="Breadcrumb">{crumb}</nav>}
      <header className="page-head">
        <div>
          <h1 ref={ref} tabIndex={-1}>{heading ?? title}</h1>
          {sub && <p>{sub}</p>}
        </div>
        {chip}
        {actions && <div className="end">{actions}</div>}
      </header>
      {children}
    </>
  );
}
