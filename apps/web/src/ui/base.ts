import { useLocation } from 'react-router';

/** "/live" inside live mode and "" elsewhere, for pages that both use. */
export const useBase = () => (useLocation().pathname.startsWith('/live/') ? '/live' : '');
