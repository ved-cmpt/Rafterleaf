import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useNavigationType } from 'react-router';
import { DOCUMENTS, PEOPLE, PROJECT, TODAY } from '../data/seed';
import { countWord } from '../domain/brief';
import { casePath, CASES } from '../domain/cases';
import { formatDate } from '../domain/dates';
import { currentRevision } from '../domain/evidence';
import { RUNS, runPath } from '../domain/runs';
import { PRODUCT_NAME, SOURCE_URL } from '../product';
import { Tile } from '../ui/Chip';
import {
  BookOpen,
  Bot,
  ChevronDown,
  ClipboardList,
  Database,
  PenLine,
  SheetIcon,
  ShieldCheck,
  Sparkles,
  type Icon,
} from '../ui/icons';
import { leaveFirstPage } from '../ui/Page';
import { FollowUpPicture, OrderPicture, PICTURE_TEXT, SourcePicture, TimelinePicture } from '../ui/Pictures';
import { Avatar } from '../ui/Profile';
import { promptOf, recordedOn } from '../ui/runs';
import { headFromRecord } from '../ui/sources';
import { Wordmark } from '../ui/Wordmark';

type SectionId = 'product' | 'ai' | 'questions';

/** Hash routing owns the address after "#", so the section links scroll and move focus themselves. */
function goTo(id: SectionId) {
  const section = document.getElementById(id);
  section?.scrollIntoView();
  section?.querySelector<HTMLElement>('h2, h3')?.focus({ preventScroll: true });
}

const NAV: [SectionId, string][] = [['product', 'Product'], ['ai', 'How the AI works'], ['questions', 'Questions']];

const procedure = currentRevision('RC-07', TODAY);
const changedOn = procedure.status === 'current' && procedure.revision.effective ? formatDate(procedure.revision.effective) : null;
const older = DOCUMENTS.filter((d) => d.documentId === 'RC-07').length > 1;

const PLACES: { icon: Icon; tone: 'amber' | 'blue' | 'red'; name: string; says: string }[] = [
  { icon: ClipboardList, tone: 'amber', name: 'The work order', says: 'Says it is waiting. Not why, or for which pump.' },
  { icon: SheetIcon, tone: 'blue', name: 'The delivery sheet', says: 'Has the new date. Not the equipment it is for.' },
  {
    icon: BookOpen,
    tone: 'red',
    name: 'The procedure',
    says: `${changedOn ? `Changed on ${changedOn}. ` : ''}${older ? 'The old one never asked for the tag.' : ''}`,
  },
];

const AI_STEPS: { icon: Icon; name: string; says: string }[] = [
  { icon: Bot, name: 'Understand', says: 'A small open model works out what you are asking.' },
  { icon: Database, name: 'Read', says: 'Agents fetch the order, delivery dates and current procedure.' },
  { icon: PenLine, name: 'Write', says: 'The model words an answer using only those records.' },
  { icon: ShieldCheck, name: 'Check', says: 'A checker rejects any answer the records do not support.' },
];

/** A picture is hidden from screen readers, so its own words follow it. */
const Shown = ({ children }: { children: string }) => <p className="sr-only">{children}</p>;

function Feature({ title, text, picture, shown, flip = false }: { title: string; text: string; picture: ReactNode; shown: string; flip?: boolean }) {
  return (
    <div className={flip ? 'landing-feature flip' : 'landing-feature'}>
      <div><h3 tabIndex={-1}>{title}</h3><p>{text}</p><Shown>{shown}</Shown></div>
      {picture}
    </div>
  );
}

function Question({ asked, children }: { asked: string; children: ReactNode }) {
  return <details><summary>{asked}<ChevronDown /></summary>{children}</details>;
}

/** A real recorded answer, word for word. */
function RecordedAnswer() {
  const run = RUNS.find((r) => r.caseId === 'revision-rc07');
  if (!run) throw new Error('The landing page needs the revision-rc07 run');
  return (
    <Question asked="What does a real AI answer look like?">
      <figure>
        <figcaption>Recorded AI run, not live. {run.model.name}, prompt {promptOf(run).toLowerCase()}, {recordedOn(run)}.</figcaption>
        <h3>{run.question}</h3>
        <ul>
          {run.claims.map((claim) => (
            <li key={claim.text}><b>{claim.text}</b> <span>Source: {claim.sources.map((key) => headFromRecord(key).label).join('; ')}</span></li>
          ))}
        </ul>
        <p>The checker rejected the first draft of this answer. <Link to={runPath(run.caseId)}>See each step</Link></p>
      </figure>
    </Question>
  );
}

export function Landing() {
  const heading = useRef<HTMLHeadingElement>(null);
  const arrived = useNavigationType() !== 'POP';
  useEffect(() => {
    document.title = PRODUCT_NAME;
    leaveFirstPage();
    if (!arrived) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
    heading.current?.focus({ preventScroll: true });
  }, [arrived]);
  const { coordinator, supervisor } = PEOPLE;

  return (
    <div className="landing">
      <button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>Skip to main content</button>
      <header className="landing-top">
        <div className="landing-in">
          <Wordmark />
          <nav aria-label="Main">
            {NAV.map(([id, label]) => <button key={id} type="button" onClick={() => goTo(id)}>{label}</button>)}
            <a href={SOURCE_URL}>GitHub</a>
          </nav>
          <Link className="btn white small" to="/overview">Try the demo</Link>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="landing-hero">
          <div className="landing-in">
            <h1 ref={heading} tabIndex={-1}>Find what is holding up the job.</h1>
            <p className="landing-lead">
              {PRODUCT_NAME} checks your work orders, deliveries, field notes and procedures, then shows the answer with the record
              that proves it.
            </p>
            <div className="landing-act">
              <Link className="btn white" to="/overview">Try the demo</Link>
              <button type="button" className="btn outline" onClick={() => goTo('ai')}>See how the AI works</button>
              <small>No sign-up. Fictional data.</small>
            </div>
            <OrderPicture />
            <Shown>{PICTURE_TEXT.order}</Shown>
          </div>
        </section>

        <section className="landing-section landing-problem">
          <div className="landing-in">
            <h2>One late part. Three places to look.</h2>
            <div className="landing-places">
              <ul>
                {PLACES.map(({ icon, tone, name, says }) => <li key={name}><Tile tone={tone} icon={icon} /><h3>{name}</h3><p>{says}</p></li>)}
              </ul>
              <p><Sparkles />{PRODUCT_NAME} reads all three and gives you one answer you can check.</p>
            </div>
          </div>
        </section>

        <section className="landing-features" id="product">
          <div className="landing-in">
            <Feature
              title="See late deliveries before the crew does"
              text="Every purchase order on one timeline. Red means the part arrives after you need it."
              picture={<TimelinePicture />}
              shown={PICTURE_TEXT.timeline}
            />
            <Feature
              flip
              title="Open the exact row or clause"
              text="Each statement links to its source. Old revisions are left out, and conflicts are shown."
              picture={<SourcePicture />}
              shown={PICTURE_TEXT.source}
            />
            <Feature
              title="Nothing goes out without approval"
              text="The coordinator fills the gap, the supervisor decides, and the history keeps both."
              picture={<FollowUpPicture />}
              shown={PICTURE_TEXT.followUp}
            />
          </div>
        </section>

        <section className="landing-section landing-ai" id="ai">
          <div className="landing-in">
            <h2 tabIndex={-1}>An AI agent that has to show its work</h2>
            <p className="landing-lead">The model writes the answer. It does not get to decide the facts.</p>
            <ol>
              {AI_STEPS.map(({ icon: IconOf, name, says }) => <li key={name}><IconOf /><h3>{name}</h3><p>{says}</p></li>)}
            </ol>
            <Link className="btn white" to="/runs">See {countWord(RUNS.length)} recorded AI runs</Link>
          </div>
        </section>

        <section className="landing-section">
          <div className="landing-in">
            <h2>Two people, two jobs</h2>
            <div className="landing-people">
              <div className="coordinator">
                <Avatar person={coordinator} />
                <h3>{coordinator.name}, {coordinator.role}</h3>
                <p>Finds the problem, confirms what is missing and writes the follow-up.</p>
              </div>
              <div className="supervisor">
                <Avatar person={supervisor} />
                <h3>{supervisor.name}, {supervisor.role}</h3>
                <p>Checks it against the same records, then approves it or sends it back.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-section landing-questions" id="questions">
          <div className="landing-in">
            <h2 tabIndex={-1}>Questions</h2>
            <Question asked="Is the data real?">
              <p>
                No. {PROJECT.name}, its people and its records are fictional. You can act as {coordinator.name} or {supervisor.name}, and
                that is a simulation, not a sign-in.
              </p>
            </Question>
            <Question asked="What can I ask in the demo?">
              <p>{countWord(CASES.length).replace(/^./, (c) => c.toUpperCase())} guided questions. Each one has a different kind of answer.</p>
              <ul>{CASES.map((c) => <li key={c.id}><Link className="link" to={casePath(c)}>{c.question}</Link></li>)}</ul>
            </Question>
            <Question asked="Does the demo call an AI model?">
              <p>
                No. The demo uses sample responses built from the records by fixed rules. The AI runs page shows real model output,
                recorded earlier on GitHub.
              </p>
            </Question>
            <RecordedAnswer />
            <Question asked="Is there a real backend?">
              <p>
                Yes. Choose Go live in the demo to use the real API and database in your own workspace for two hours. It runs no AI
                model.
              </p>
            </Question>
            <Question asked="Does approving something contact anyone?">
              <p>No. It is only saved in your workspace. Nobody is contacted, and no work is authorized.</p>
            </Question>
          </div>
        </section>

        <section className="landing-in">
          <div className="landing-end">
            <h2>Work through a late delivery in two minutes</h2>
            <Link className="btn primary" to="/orders/WO-1042">Open WO-1042</Link>
          </div>
        </section>
      </main>

      <footer className="landing-in landing-foot">
        <Wordmark />
        <span>Fictional data. MIT licence.</span>
        <a href={SOURCE_URL}>GitHub</a>
      </footer>
    </div>
  );
}
