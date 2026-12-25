import { createContext, use, type Dispatch } from 'react';
import type { Action, DemoState } from '../domain/workflow';

export const DemoContext = createContext<{ state: DemoState; act: Dispatch<Action> } | null>(null);

export function useDemo() {
  const value = use(DemoContext);
  if (!value) throw new Error('useDemo needs a DemoContext');
  return value;
}
