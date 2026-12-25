import { useEffect } from 'react';
import { Link } from 'react-router';
import { PEOPLE, PROJECT } from '../data/seed';
import { formatDate } from '../domain/dates';
import { RUNS, runPath } from '../domain/runs';
import { findingFor, findOrder, followUpRule } from '../domain/findings';
import { resolveSource, sourceLabel } from '../domain/evidence';
import { DEMO_LABEL, PRODUCT_BENEFIT, PRODUCT_NAME, SOURCE_URL } from '../product';
import { Answer, findingHeading, findingSources, leadSource, WithEvidence } from '../ui/Investigation';
import { CaseList } from '../ui/CaseList';
import { recordedOn } from '../ui/runs';
import { STATUS_LABEL } from '../ui/labels';
import { SkipLink } from '../ui/SkipLink';
import { Wordmark } from '../ui/Wordmark';

function featured() {
  const order = findOrder('WO-1042');
  const finding = order && findingFor(order);
  if (!finding?.delivery?.expected) throw new Error('The featured work order needs an expected delivery');
  return { ...finding, delivery: { ...finding.delivery, expected: finding.delivery.expected } };
}

/** A real recorded answer, word for word. */
function RecordedAnswer() {
  const run = RUNS.find((r) => r.caseId === 'revision-rc07');
  if (!run) throw new Error('The landing page needs the revision-rc07 run');
  return (
    <section className="wrap recorded">
      <div>
        <h2>The same questions, answered by an AI agent</h2>
        <p>
          A coordinator agent plans the reads, uses record tools, and asks a separate procurement agent for delivery dates. A
          small open model then words the answer. Python decides the dates and the status, and a checker withholds any answer that
          does not match the records.
        </p>
        <p>It runs on GitHub, not on this site, so the answers here are recordings.</p>
        <Link className="btn" to="/runs">See all four AI runs</Link>
      </div>
      <figure>
        <figcaption>
          <strong>Recorded run</strong> <span>{run.model.name}, {recordedOn(run)}</span>
        </figcaption>
        <h3>{run.question}</h3>
        <ul>
          {run.claims.map((claim) => (
            <li key={claim.text}>
              <p>{claim.text}</p>
              <p className="sub">Source: {claim.sources.map((key) => sourceLabel(resolveSource(key))).join('; ')}</p>
            </li>
          ))}
        </ul>
        <p>The checker rejected the first draft of this answer. <Link to={runPath(run.caseId)}>See each step</Link></p>
      </figure>
    </section>
  );
}

export function Landing() {
  useEffect(() => {
    document.title = PRODUCT_NAME;
  }, []);
  const finding = featured();
  const { order, delivery } = finding;
  const rule = followUpRule();
  const { coordinator, supervisor } = PEOPLE;

  const records = [
    {
      name: `Work order ${order.id}`,
      says: STATUS_LABEL[order.status],
      gap: 'No delivery date, and the equipment tag is blank.',
    },
    {
      name: `Purchase order ${delivery.poNumber}`,
      says: `Required ${formatDate(delivery.required)}, expected ${formatDate(delivery.expected)}`,
      gap: 'Does not say which equipment the kit is for.',
    },
    {
      name: sourceLabel(resolveSource(rule.key)),
      says: rule.text,
      gap: 'An older revision never asked for the tag.',
    },
  ];

  return (
    <div className="landing">
      <SkipLink />
      <header className="bar">
        <div className="bar-inner">
          <Wordmark />
          <nav aria-label="Main">
            <Link to="/orders">Try the demo</Link>
            <Link to="/runs">AI runs</Link>
            <a href={SOURCE_URL}>View source</a>
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="hero wrap">
          <div>
            <h1>Know what is holding up a work order, and which record says so.</h1>
            <p className="intro">{PRODUCT_BENEFIT}</p>
            <div className="actions">
              <Link className="btn primary" to="/orders">Try the demo</Link>
              <a className="btn" href={SOURCE_URL}>View source</a>
            </div>
          </div>
          <div className="trace">
            <h2>One late kit, three records</h2>
            <ol>
              {records.map((r) => (
                <li key={r.name}>
                  <h3>{r.name}</h3>
                  <p>{r.says}</p>
                  <p className="gap">{r.gap}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="preview">
          <div className="wrap">
            <h2>The answer, with its sources open beside it</h2>
            <p className="intro">
              A coordinator going into a meeting should not have to search a spreadsheet, a field note and a procedure.
              This is the demo’s own screen. Select a source to open the row or clause behind each sentence.
            </p>
            <div className="frame">
              <p className="frame-label"><strong>{DEMO_LABEL}</strong> <span>{PROJECT.name}, a fictional project</span></p>
              <WithEvidence
                sources={findingSources(finding)}
                initial={leadSource(finding)}
                level="h3"
                main={(open, selected) => (
                  <Answer
                    heading={findingHeading(finding)}
                    claims={finding.claims}
                    limits={finding.limits}
                    open={open}
                    selected={selected}
                    level="h3"
                  />
                )}
              />
            </div>
          </div>
        </section>

        <section className="wrap guided">
          <h2>Four questions, four kinds of result</h2>
          <p className="intro">
            Records can be complete, out of date, contradictory or silent. {PRODUCT_NAME} says which, and shows why.
          </p>
          <CaseList />
          <p>
            The <Link to="/report">weekly report</Link> counts deliveries and reviews for the same project, and every count
            opens its records.
          </p>
        </section>

        <section className="wrap steps">
          <h2>From the answer to an approved follow-up</h2>
          <ol>
            <li>
              <h3>{coordinator.name} confirms the missing tag</h3>
              <p>Zone {order.zone} has more than one pump. {PRODUCT_NAME} asks which one and never fills it in.</p>
            </li>
            <li>
              <h3>{coordinator.name} edits and submits the request</h3>
              <p>It stays blocked until every required field is there. Once submitted, that version is locked.</p>
            </li>
            <li>
              <h3>{supervisor.name} approves it or sends it back</h3>
              <p>A different person decides, with the same sources in view. Returning it takes a written reason.</p>
            </li>
            <li>
              <h3>The history keeps every step</h3>
              <p>Who did what, to which version, and why.</p>
            </li>
          </ol>
          <Link className="btn primary" to={`/orders/${order.id}`}>Work through {order.id}</Link>
        </section>

        <RecordedAnswer />

        <section className="wrap facts">
          <h2>What is real here</h2>
          <dl className="fields jobs">
            <div>
              <dt>Built-in demo</dt>
              <dd>
                Runs in your browser. Its answers are sample responses, put together from the records by fixed rules. Switching
                between {coordinator.name} and {supervisor.name} is a simulation, not a sign-in.
              </dd>
            </div>
            <div>
              <dt>AI runs</dt>
              <dd>Real output from an AI model, recorded earlier on GitHub and shown unedited.</dd>
            </div>
            <div>
              <dt>Live server</dt>
              <dd>
                A real API and database, which you can switch to from the demo. It gives you your own workspace for two hours and
                runs no AI model.
              </dd>
            </div>
            <div>
              <dt>The records</dt>
              <dd>All fictional. Approving a follow-up contacts nobody and authorizes no work.</dd>
            </div>
          </dl>
        </section>
      </main>

      <footer className="foot">
        <div className="wrap">
          <span>{PRODUCT_NAME}</span>
          <span>Fictional data</span>
          <span>MIT licence</span>
          <a href={SOURCE_URL}>Source on GitHub</a>
        </div>
      </footer>
    </div>
  );
}
