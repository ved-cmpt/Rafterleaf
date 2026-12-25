import type { SessionOut } from './api-types';

/*
 * sessionStorage lasts as long as the tab and is never sent anywhere. The token is kept here and
 * nowhere else. Browsers can block it, and then live mode simply does not survive a reload.
 */
const SESSION = 'rafterleaf.live';
const TEXTS = 'rafterleaf.text';

export interface SavedSession {
  token: string;
  session: SessionOut;
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is blocked or full. The copy in memory still works.
  }
}

export const readSession = () => read<SavedSession>(SESSION);
export const writeSession = (value: SavedSession | null) => write(SESSION, value);

/** Text the visitor typed that the server has not saved, by field. */
export type Texts = Readonly<Record<string, string>>;
export const requestField = (orderId: string) => `request:${orderId}`;
export const reasonField = (orderId: string) => `reason:${orderId}`;

export const readTexts = (): Texts => read<Texts>(TEXTS) ?? {};
export const writeTexts = (value: Texts) => write(TEXTS, Object.keys(value).length > 0 ? value : null);
