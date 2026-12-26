import { createContext, use, useEffect, useEffectEvent, useState } from 'react';
import type { Routes, SessionOut } from './api-types';
import { Problem, type CallOptions } from './client';
import type { Texts } from './store';

export type Call = <R extends keyof Routes>(route: R, options?: CallOptions<R>) => Promise<Routes[R]['reply']>;

export interface Live {
  /** Null in the built-in demo. Kept after the workspace ends, so the page can stay as it was. */
  session: SessionOut | null;
  ended: boolean;
  /** When the visitor asked for a workspace, while the server has not answered yet. */
  wakingSince: number | null;
  /** Why the last start failed. */
  startProblem: Problem | null;
  start: () => void;
  cancel: () => void;
  /** Ends the workspace on the server, forgets it here and opens a built-in page. */
  leave: (to: string) => void;
  /** Where a live page sends a visitor who has no workspace. */
  exitTo: string;
  call: Call;
  /** Goes up after every change the server accepted, so counts in the frame can follow. */
  changes: number;
  switchTo: (personId: string) => Promise<void>;
  texts: Texts;
  keepText: (field: string, text: string | null) => void;
}

export const LiveContext = createContext<Live | null>(null);

export function useLive(): Live {
  const value = use(LiveContext);
  if (!value) throw new Error('useLive needs a LiveContext');
  return value;
}

/** For pages inside live mode, where a session always exists. */
export function useWorkspace(): Live & { session: SessionOut } {
  const live = useLive();
  if (!live.session) throw new Error('This page needs a live workspace');
  return { ...live, session: live.session };
}

const asProblem = (error: unknown) =>
  error instanceof Problem ? error : new Problem('unreadable', 'The live server sent an answer that could not be read. Try again.');

/**
 * Loads from the API, again whenever the person or workspace changes. What was already on the page
 * stays there while loading and after a failure, so a form is never taken away from its reader.
 * A new `again` loads once more and keeps the old data on the page meanwhile.
 */
export function useLoad<T>(name: string, load: (call: Call, signal: AbortSignal) => Promise<T>, again = '') {
  const { call, session } = useWorkspace();
  const [round, setRound] = useState(0);
  const [data, setData] = useState<{ name: string; value: T } | null>(null);
  const [settled, setSettled] = useState<{ id: string; problem: Problem | null } | null>(null);
  const id = [name, session.persona.id, session.expiresAt, round, again].join('|');
  const run = useEffectEvent((signal: AbortSignal) => load(call, signal));

  useEffect(() => {
    const stop = new AbortController();
    run(stop.signal).then(
      (value) => {
        if (stop.signal.aborted) return;
        setData({ name, value });
        setSettled({ id, problem: null });
      },
      (error: unknown) => {
        if (!stop.signal.aborted) setSettled({ id, problem: asProblem(error) });
      },
    );
    return () => stop.abort();
  }, [id, name]);

  const loading = settled?.id !== id;
  return {
    data: data?.name === name ? data.value : null,
    loading,
    problem: loading ? null : settled.problem,
    reload: () => setRound((n) => n + 1),
  };
}

/** Runs one change at a time and keeps why it failed. */
export function useChange(after: () => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const run = async (change: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await change();
      after();
    } catch (error) {
      const failed = asProblem(error);
      setProblem(failed);
      // Someone else changed it, or the reply was lost. Either way the server knows the truth.
      if (['conflict', 'no_reply', 'timeout'].includes(failed.kind)) after();
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, run };
}
