import conflict from '../../../../data/runs/conflict-1048.json';
import delivery from '../../../../data/runs/delivery-1042.json';
import noDate from '../../../../data/runs/no-date-1044.json';
import revision from '../../../../data/runs/revision-rc07.json';
import type { CaseStatus, GuidedCase } from './cases';
import type { SourceKey } from './evidence';

/** Follows agents/schemas/recorded-run.schema.json. */
export interface RecordedRun {
  runId: string;
  caseId: GuidedCase['id'];
  question: string;
  orderId: string | null;
  status: CaseStatus;
  claims: { text: string; sources: SourceKey[] }[];
  missingFields: string[];
  followUpQuestion: string | null;
  steps: RunStep[];
  model: { name: string; digest: string };
  embeddingModel: { name: string; digest: string };
  promptVersion: string;
  recordedAt: string;
  commit: string;
  workflowRunUrl: string;
  durationMs: number;
}

export interface RunStep {
  n: number;
  kind: 'kernel' | 'mcp' | 'a2a' | 'model' | 'validation';
  name: string;
  outcome: 'ok' | 'refused' | 'failed';
  ms: number;
  sources: SourceKey[];
}

/** The files in data/runs, unchanged and in the order of the guided cases. */
export const RUNS = [delivery, revision, conflict, noDate] as readonly RecordedRun[];

export const runPath = (caseId: string) => `/runs/${caseId}`;

export interface Repair {
  failedCheck: number;
  rewrite: number;
  passedCheck: number;
}

/** The failed check and the second attempt, if the run needed one. */
export function repairOf({ steps }: Pick<RecordedRun, 'steps'>): Repair | null {
  const failed = steps.findIndex((s) => s.kind === 'validation' && s.outcome === 'failed');
  if (failed < 0) return null;
  const after = steps.slice(failed + 1);
  const rewrite = after.find((s) => s.name === 'write_answer');
  const passed = after.find((s) => s.kind === 'validation' && s.outcome === 'ok');
  const failedStep = steps[failed];
  return failedStep && rewrite && passed ? { failedCheck: failedStep.n, rewrite: rewrite.n, passedCheck: passed.n } : null;
}
