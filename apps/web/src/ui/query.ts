import { useLocation } from 'react-router';

/** One value after "?" in the page address, such as the work order in "/review?order=WO-1042". */
export const useQuery = (name: string) => new URLSearchParams(useLocation().search).get(name);
