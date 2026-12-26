import { createContext } from 'react';

/** True inside a product picture on the landing page. Nothing there may take focus or change the page title. */
export const StillContext = createContext(false);
