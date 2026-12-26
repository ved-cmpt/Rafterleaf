import { createContext, type ComponentType } from 'react';
import type { SourceKey } from '../domain/evidence';
import { BuiltInSource } from './BuiltInSource';
import { headFromRecord, type SourceHead } from './sources';

/** Where citations are looked up. Live mode replaces this with the API. */
export const EvidenceContext = createContext<{
  head: (key: SourceKey) => SourceHead;
  Source: ComponentType<{ source: SourceKey }>;
}>({ head: headFromRecord, Source: BuiltInSource });
