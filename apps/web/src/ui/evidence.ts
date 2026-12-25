import { createContext, type ComponentType } from 'react';
import { resolveSource, sourceLabel, type SourceKey } from '../domain/evidence';
import { BuiltInSource } from './BuiltInSource';

/** Where citations are looked up. Live mode replaces this with the API. */
export const EvidenceContext = createContext<{
  label: (key: SourceKey) => string;
  Source: ComponentType<{ source: SourceKey }>;
}>({
  label: (key) => sourceLabel(resolveSource(key)),
  Source: BuiltInSource,
});
