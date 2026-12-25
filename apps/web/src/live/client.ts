import type { ErrorOut, NewSessionOut, Routes } from './api-types';

/** The hosted API. Tests build the site against a local one. */
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'https://rafterleaf-api.onrender.com';

/** A sleeping server needs about a minute to start. */
export const WAKE_LIMIT_MS = 90_000;
const HEALTH_TRY_MS = 30_000;
const RETRY_PAUSE_MS = 3_000;
const SESSION_TRIES = 3;

export type ProblemKind =
  | 'cancelled'
  | 'offline'
  | 'no_reply'
  | 'timeout'
  | 'expired'
  | 'conflict'
  | 'too_many'
  | 'unavailable'
  | 'refused'
  | 'unreadable';

/** Any failed call, with a message that can be shown as it is. */
export class Problem extends Error {
  constructor(
    readonly kind: ProblemKind,
    message: string,
    /** Seconds the server asked to wait. */
    readonly retryAfter: number | null = null,
  ) {
    super(message);
  }
}

export const isOffline = () => navigator.onLine === false;
const offline = () => new Problem('offline', 'This device is offline. Check your connection and try again.');
const cancelled = () => new Problem('cancelled', 'Cancelled.');

const seconds = (n: number) => (n === 1 ? '1 second' : `${n} seconds`);
const minutes = (n: number) => (n === 1 ? '1 minute' : `${n} minutes`);
const wait = (after: number | null) => {
  if (!after) return 'Wait a moment and try again.';
  return `Try again in ${after < 120 ? seconds(after) : minutes(Math.round(after / 60))}.`;
};

/** Turns a refusal into plain words. The server's own wording is used where it is already plain. */
export function problemFrom(status: number, body: Partial<ErrorOut> | null, retryAfter: number | null): Problem {
  const said = body?.message ?? null;
  if (status === 401) return new Problem('expired', 'This live workspace has ended.');
  if (status === 409 && said) return new Problem('conflict', said);
  if (status === 429) {
    if (body?.code === 'workspace_full') return new Problem('too_many', 'This live workspace has reached its limit of steps. Leave it and start a new one.');
    const reason =
      body?.code === 'too_many_workspaces'
        ? 'Too many live workspaces were started from your network in the last hour.'
        : 'Too many requests in a short time.';
    return new Problem('too_many', `${reason} ${wait(retryAfter)}`, retryAfter);
  }
  if (status === 503 && body?.code === 'demo_busy') {
    return new Problem('unavailable', `Every live workspace is in use. ${wait(retryAfter)}`, retryAfter);
  }
  if (status === 502 || status === 503 || status === 504) {
    const reason = body?.code === 'unavailable' ? 'The live server cannot reach its database right now.' : 'The live server is not ready yet.';
    return new Problem('unavailable', `${reason} ${wait(retryAfter)}`, retryAfter);
  }
  if (status < 500 && said) return new Problem('refused', said);
  return new Problem('unreadable', 'Something went wrong on the live server. Try again.');
}

interface Request {
  method: string;
  path: string;
  token?: string;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

async function send({ method, path, token, body, signal, timeoutMs = WAKE_LIMIT_MS }: Request): Promise<unknown> {
  if (isOffline()) throw offline();
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), timeoutMs);
  let status: number;
  let text: string;
  let retryAfter: number | null;
  try {
    const response = await fetch(API_URL + path, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, limit.signal]) : limit.signal,
    });
    status = response.status;
    retryAfter = Number(response.headers.get('Retry-After')) || null;
    text = await response.text();
  } catch {
    if (signal?.aborted) throw cancelled();
    if (limit.signal.aborted) throw new Problem('timeout', `The live server did not answer within ${seconds(Math.round(timeoutMs / 1000))}.`);
    throw isOffline() ? offline() : new Problem('no_reply', 'The live server could not be reached.');
  } finally {
    clearTimeout(timer);
  }

  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      if (status < 400) throw new Problem('unreadable', 'The live server sent an answer that could not be read. Try again.');
    }
  }
  if (status >= 400) throw problemFrom(status, parsed as Partial<ErrorOut> | null, retryAfter);
  return parsed;
}

type Route = keyof Routes;
export interface CallOptions<R extends Route> {
  /** Fills the {names} in the route. */
  params?: Record<string, string>;
  query?: Record<string, string | number | null | undefined>;
  body?: Routes[R]['body'];
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** One typed call. The route, body and reply come from the server's OpenAPI file. */
export async function call<R extends Route>(token: string, route: R, options: CallOptions<R> = {}): Promise<Routes[R]['reply']> {
  const { params = {}, query = {}, body, signal, timeoutMs } = options;
  const [method = '', template = ''] = route.split(' ');
  const path = template.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(params[name] ?? ''));
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) => (value === null || value === undefined || value === '' ? [] : [[key, String(value)]])),
  ).toString();
  const reply = await send({ method, path: `/api/v1${path}${search && `?${search}`}`, token, body, signal, timeoutMs });
  return reply as Routes[R]['reply'];
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(cancelled());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });
}

const mayPass = (problem: unknown) =>
  problem instanceof Problem && ['no_reply', 'timeout', 'unavailable', 'unreadable'].includes(problem.kind);

/**
 * Waits for the server to wake, then starts a workspace. The waiting uses the health address,
 * which touches no database and creates nothing, so repeating it is harmless.
 */
export async function startWorkspace(signal: AbortSignal): Promise<NewSessionOut> {
  const deadline = Date.now() + WAKE_LIMIT_MS;
  const left = () => deadline - Date.now();
  const tooLate = () => new Problem('timeout', `The live server did not answer within ${seconds(WAKE_LIMIT_MS / 1000)}.`);

  for (;;) {
    try {
      await send({ method: 'GET', path: '/health/live', signal, timeoutMs: Math.min(HEALTH_TRY_MS, left()) });
      break;
    } catch (problem) {
      if (!mayPass(problem)) throw problem;
      if (left() <= RETRY_PAUSE_MS) throw tooLate();
      await pause(RETRY_PAUSE_MS, signal);
    }
  }
  for (let attempt = 1; ; attempt++) {
    try {
      const reply = await send({ method: 'POST', path: '/api/v1/demo/sessions', signal, timeoutMs: Math.max(1_000, left()) });
      return reply as NewSessionOut;
    } catch (problem) {
      const after = problem instanceof Problem ? (problem.retryAfter ?? RETRY_PAUSE_MS / 1000) : 0;
      // A long wait means the demo is full, so asking again now cannot help.
      if (!mayPass(problem) || attempt === SESSION_TRIES || after > 30 || left() <= after * 1000) throw problem;
      await pause(after * 1000, signal);
    }
  }
}
