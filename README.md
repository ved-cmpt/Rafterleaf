# Rafterleaf

Rafterleaf helps construction teams trace a work order back to the records behind it.

**Live demo:** https://rafterleaf.onrender.com

A coordinator asks what is holding up a work order. The answer sits beside its evidence: the spreadsheet row, the field note, or the exact clause of the current procedure. If a required detail is missing, the app asks for it instead of guessing. A different person then approves the follow-up or returns it with a reason.

## What works today

- The WO-1042 case from start to finish: answer, evidence, missing equipment tag, draft, review, history and reset.
- Nine fictional work orders with search and filters. Every date difference and count is calculated from the seed records.
- Submitted versions are locked, authors cannot decide on their own drafts, and approving twice records one follow-up.

## What is simulated

This is a guided demo with sample responses. It runs in the browser, and no AI model or server is involved. Answers are put together from the records by fixed rules. The role switch is not a sign-in. Changes stay in the tab and clear on reload. All projects, people and records are fictional.

## Run it

Node 22.12 or newer is the only requirement.

```sh
npm ci
npm run demo
```

## Check it

```sh
npm run check:public                # types, lint, unit tests, build, scan
npx playwright install chromium     # once, for the browser tests
npm run test:e2e                    # full flow, keyboard, layout, accessibility
```

The browser tests run against the production build, so run `check:public` or `build:public` first.

## Where things are

| Path | Contents |
|---|---|
| `apps/web/src/data` | Seed records and the fixed demo clock |
| `apps/web/src/domain` | Findings, citations, revision choice and review rules |
| `apps/web/src/pages`, `apps/web/src/ui` | Screens and components |
| `apps/web/tests` | Browser tests |
| `render.yaml` | Static site hosting |

## Licence

MIT. The bundled Archivo typeface is under the SIL Open Font License 1.1.
