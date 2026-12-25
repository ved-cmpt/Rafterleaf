import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const ID = 'virtual:comparison';
const RESULTS = ['development', 'holdout'].map((name) =>
  fileURLToPath(new URL(`../../agents/evaluation/results/${name}.json`, import.meta.url)),
);

/** Gives the site the summaries of the prompt comparison. The full result files never reach the browser. */
export function comparison(): Plugin {
  return {
    name: 'comparison-summaries',
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    load(id) {
      if (id !== `\0${ID}`) return undefined;
      const halves = RESULTS.map((file) => {
        this.addWatchFile(file);
        const { split, model, workflowRunUrl, summary } = JSON.parse(readFileSync(file, 'utf8'));
        return { split, model: model.name, workflowRunUrl, summary };
      });
      return `export const COMPARISON = ${JSON.stringify(halves)};`;
    },
  };
}
