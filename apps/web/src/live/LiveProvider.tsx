import { useMemo, useRef, useState, type ReactNode } from 'react';
import { call, Problem, startWorkspace } from './client';
import { LiveContext, type Live } from './live';
import { readSession, readTexts, writeSession, writeTexts, type SavedSession, type Texts } from './store';

const LEAVE_LIMIT_MS = 10_000;

/** Holds the live workspace, if there is one. Loading the site never contacts the API from here. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<SavedSession | null>(readSession);
  // The token of the workspace that ended, so a late answer cannot end the one after it.
  const [endedToken, setEndedToken] = useState<string | null>(null);
  const [wakingSince, setWakingSince] = useState<number | null>(null);
  const [startProblem, setStartProblem] = useState<Problem | null>(null);
  const [texts, setTexts] = useState<Texts>(readTexts);
  const [exitTo, setExitTo] = useState('/live');
  const [changes, setChanges] = useState(0);
  const waking = useRef<AbortController | null>(null);

  const value = useMemo((): Live => {
    const ended = saved !== null && endedToken === saved.token;
    const store = (next: SavedSession | null) => {
      writeSession(next);
      setSaved(next);
    };
    const stopWaking = () => {
      waking.current?.abort();
      waking.current = null;
      setWakingSince(null);
    };
    const callLive: Live['call'] = async (route, options) => {
      if (!saved || ended) throw new Problem('expired', 'This live workspace has ended.');
      try {
        const reply = await call(saved.token, route, options);
        if (!route.startsWith('GET ')) setChanges((n) => n + 1);
        return reply;
      } catch (error) {
        if (error instanceof Problem && error.kind === 'expired') {
          if (readSession()?.token === saved.token) writeSession(null);
          setEndedToken(saved.token);
        }
        throw error;
      }
    };

    return {
      session: saved?.session ?? null,
      ended,
      wakingSince,
      startProblem,
      start: () => {
        stopWaking();
        const attempt = new AbortController();
        waking.current = attempt;
        setStartProblem(null);
        setWakingSince(Date.now());
        startWorkspace(attempt.signal).then(
          ({ token, ...session }) => {
            if (attempt.signal.aborted) return;
            store({ token, session });
            setExitTo('/live');
            setWakingSince(null);
          },
          (error: unknown) => {
            if (attempt.signal.aborted) return;
            setStartProblem(error instanceof Problem ? error : new Problem('unreadable', 'The live server could not start a workspace.'));
            setWakingSince(null);
          },
        );
      },
      cancel: stopWaking,
      exitTo,
      leave: (to) => {
        setExitTo(to);
        stopWaking();
        setStartProblem(null);
        // The page does not wait for this. A workspace that is not ended here ends by itself.
        if (saved && !ended) void call(saved.token, 'DELETE /session', { timeoutMs: LEAVE_LIMIT_MS }).catch(() => undefined);
        store(null);
      },
      call: callLive,
      changes,
      switchTo: async (personId) => {
        const session = await callLive('PUT /session/persona', { body: { personId } });
        if (saved) store({ token: saved.token, session });
      },
      texts,
      keepText: (field, text) =>
        setTexts((now) => {
          const others = Object.fromEntries(Object.entries(now).filter(([key]) => key !== field));
          const next = text === null ? others : { ...others, [field]: text };
          writeTexts(next);
          return next;
        }),
    };
  }, [saved, endedToken, wakingSince, startProblem, texts, exitTo, changes]);

  return <LiveContext value={value}>{children}</LiveContext>;
}
