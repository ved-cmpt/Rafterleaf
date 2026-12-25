import { readFileSync, readdirSync } from 'node:fs';
import { COMPARISON } from 'virtual:comparison';
import { describe, expect, it } from 'vitest';
import { CASES } from './cases';
import { labelFromKey, resolveSource, sourceLabel } from './evidence';
import { repairOf, RUNS } from './runs';

const root = new URL('../../../../', import.meta.url);
const json = (path: string) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));

describe('recorded runs', () => {
  it('are the saved files, unchanged, one for each guided case', () => {
    expect(readdirSync(new URL('data/runs/', root)).sort()).toEqual(CASES.map((c) => `${c.id}.json`).sort());
    for (const run of RUNS) expect(run).toEqual(json(`data/runs/${run.caseId}.json`));
    expect(RUNS.map((r) => [r.caseId, r.question])).toEqual(CASES.map((c) => [c.id, c.question]));
  });

  it('cite sources that open in the evidence panel', () => {
    const keys = RUNS.flatMap((r) => [...r.claims, ...r.steps].flatMap((c) => c.sources));
    expect(keys.length).toBeGreaterThan(10);
    for (const key of keys) expect(labelFromKey(key)).toBe(sourceLabel(resolveSource(key)));
  });

  it('reach the same status as the fixed rules', () => {
    expect(RUNS.map((r) => r.status)).toEqual(CASES.map((c) => c.status));
  });

  it('show the one repair', () => {
    expect(RUNS.map(repairOf)).toEqual([null, { failedCheck: 6, rewrite: 7, passedCheck: 8 }, null, null]);
  });
});

it('takes the comparison from the result files, without the cases themselves', () => {
  const [development, holdout] = COMPARISON;
  expect(development.summary).toEqual(json('agents/evaluation/results/development.json').summary);
  expect(holdout.summary).toEqual(json('agents/evaluation/results/holdout.json').summary);
  expect(Object.keys(holdout).sort()).toEqual(['model', 'split', 'summary', 'workflowRunUrl']);
});
