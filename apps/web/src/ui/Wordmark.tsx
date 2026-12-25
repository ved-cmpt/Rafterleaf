import { Link } from 'react-router';
import { PRODUCT_NAME } from '../product';

export function Wordmark() {
  return (
    <Link to="/" className="wordmark">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path d="M5 19 16 8l11 11M10.5 18v7M16 13v12M21.5 18v7" />
      </svg>
      {PRODUCT_NAME}
    </Link>
  );
}
