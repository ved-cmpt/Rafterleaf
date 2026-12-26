import { Link } from 'react-router';
import { PRODUCT_NAME } from '../product';

export function Wordmark() {
  return (
    <Link to="/" className="logo">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="#a9e8c6" />
        <path
          d="M6 18.5 16 8.5l10 10M11 17.5V24M16 13v11M21 17.5V24"
          fill="none"
          stroke="#0c3b2a"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {PRODUCT_NAME}
    </Link>
  );
}
