# Testing

Each check below is PASS, FAIL or NOT RUN. PASS means the named test or run was really carried out, on December 25, 2026. Where part of a check used a stand-in, the note says so.

`npm run test:live` is the only browser suite that uses the real API and a real PostgreSQL database. In `apps/web/tests/live-start.spec.ts` the API answers are written by the test.

| ID | Check | Result | Proof |
|---|---|---|---|
| A01 | A fresh copy builds and runs with Node only | PASS | The [checks workflow](https://github.com/ved-cmpt/rafterleaf/actions/workflows/checks.yml) starts from a clean checkout with `npm ci`, then builds and tests the site |
| A02 | WO-1042 shows the right dates, the four-day gap, no receipt, the current clause and the missing tag | PASS | `apps/web/src/domain/findings.test.ts`; `test_wo_1042_names_the_dates_the_rule_and_the_missing_tag` in `server/tests/test_records.py` |
| A03 | A missing tag blocks submission, and changed evidence blocks approval | PASS | `test_a_changed_record_blocks_approval_until_a_new_version` and `test_the_whole_story` in `server/tests/test_review.py`; "a source record that changes during review blocks the approval" in `apps/web/tests-live/flow.spec.ts` |
| A04 | Two decisions at once, or a lost reply, still give one follow-up | PASS | `test_two_decisions_at_once_leave_one` in `server/tests/test_review.py`; `server/tests/test_delivery.py`, which uses the test-only delivery service; "a lost reply shows what the server really saved" in `apps/web/tests-live/failures.spec.ts` |
| A05 | One project cannot see another's data, and the server refuses self-approval | PASS | `server/tests/test_access.py`; `test_nobody_decides_on_their_own_follow_up` in `server/tests/test_review.py` |
| A06 | An unsafe note changes nothing | PASS | `test_the_unsafe_note_is_only_text` in `server/tests/test_records.py`; `test_the_unsafe_note_is_only_data` in `agents/tests/test_coordinator.py`, with a scripted model |
| A07 | Old revisions are left out, conflicts are shown and missing facts are admitted | PASS | `server/tests/test_rules.py`; `apps/web/tests/cases.spec.ts`; the four recorded runs in `data/runs/` |
| A08 | A real MCP session lists its tools, reads within its project and refuses the rest | PASS | `agents/tests/test_mcp.py` |
| A09 | A real A2A exchange covers the card, a message, its result, a timeout and a wrong project | PASS | `agents/tests/test_a2a.py` |
| A10 | A real Semantic Kernel run reaches the checker, and a bad claim is rejected | PASS | [Recorded run](https://github.com/ved-cmpt/rafterleaf/actions/runs/51758649220) with a real model: `data/runs/revision-rc07.json` has a failed check and a repair. `test_two_bad_answers_are_withheld` uses a scripted model |
| A11 | Agent search uses keyword and vector results from current documents only | PASS | `test_hybrid_search_uses_current_revisions_only` in `agents/tests/test_mcp.py`, on PostgreSQL with pgvector |
| A12 | Four real recorded runs on GitHub match the recorded-run format | PASS | [Recorded run](https://github.com/ved-cmpt/rafterleaf/actions/runs/51758649220); `agents/tests/test_recorded_runs.py` |
| A13 | With the API asleep, slow or down, the website still works | PASS | `apps/web/tests/live-start.spec.ts`, with a stand-in for the API; `apps/web/tests-live/failures.spec.ts`. The hosted service was awake when checked, so a real wake-up from sleep has not been timed |
| A14 | The site works on a phone with the owner's computer off | NOT RUN | Needs a real phone and the computer switched off. Tests at phone width are not the same thing |
| A15 | No secrets, private details or paid services | PASS | `npm run scan` covers source and build. Hosting uses free plans, and the model runs on GitHub's standard runners |
| A16 | Keyboard use, phone layout and automated accessibility checks | PASS | `keyboard.spec.ts`, `frame.spec.ts` and each screen's own file in `apps/web/tests/`; `screens.spec.ts` and the keyboard test in `apps/web/tests-live/`. The whole WO-1042 flow also runs at 390 px. Widths are 360, 390, 768, 1024 and 1440 px. No screen reader was used |
| A17 | The prompt comparison can be repeated and shows real counts and failures | PASS | Runs for the [development](https://github.com/ved-cmpt/rafterleaf/actions/runs/51754396412) and [held-back](https://github.com/ved-cmpt/rafterleaf/actions/runs/51755667376) cases; `agents/tests/test_evaluation.py`. The held-back cases were run once, on purpose |
| A18 | Database setup and sample data can be run twice safely | PASS | `test_seeding_twice_changes_nothing` in `server/tests/test_records.py`; `test_migrations_match_the_models_and_can_be_undone` in `server/tests/test_service.py` |
| A19 | The history cannot be edited and hides protected data | PASS | `test_history_cannot_be_changed_or_deleted` in `server/tests/test_review.py`; `test_refusals_are_recorded_without_the_hidden_record` in `server/tests/test_access.py` |
| A20 | An earlier working version can be restored | PASS for the website, NOT RUN for hosting | Commit `d62b369` was exported to an empty folder, installed, built, and passed its own 48 browser tests. Rolling back on Render, or rolling back the hosted database, has not been tried |

## Checked by hand

An earlier build of the website, before the redesign, was run once against the hosted API and its database: start a workspace, confirm the tag, submit, approve, leave. The workspace was ready in about five seconds, the approval showed `not_connected`, and leaving deleted the session. Only the page files came from a local build.

## Not checked

- The visitor address that the hosted API sees, which the limit for each visitor depends on. The steps are in [server/README.md](../server/README.md).
- A real wake-up of the hosted API after it has slept.
- Browsers other than Chromium.
