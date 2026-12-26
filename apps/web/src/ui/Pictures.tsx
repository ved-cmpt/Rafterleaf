import type { ReactNode } from 'react';
import { PEOPLE, TODAY } from '../data/seed';
import { briefFor, factsOf, type BriefRow, type Facts } from '../domain/brief';
import { formatDate } from '../domain/dates';
import { resolveSource } from '../domain/evidence';
import { allFindings, findingFor, findOrder } from '../domain/findings';
import { initialState } from '../domain/workflow';
import type { Sourcing } from './Citation';
import { DemoContext } from './demo';
import { FollowUpCard } from './FollowUpCard';
import { Frame } from './Frame';
import { ORDER_STATUS } from './labels';
import { OrderView } from './OrderView';
import { demoFrame } from './Shell';
import { SourcePanel } from './SourcePanel';
import { StillContext } from './still';
import { Timeline, timelineRows } from './Timeline';

/*
 * The product pictures on the landing page. They are the real screens with the real records, drawn
 * from a fresh demo, so they cannot show anything the product does not.
 */

const FRESH = { state: initialState(), act: () => undefined };
const STILL: Sourcing = { open: () => undefined, selected: '' };

/** Cannot be focused, clicked or read out. The text beside a picture says what it shows. */
function Picture({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className={className} inert aria-hidden="true">
      <StillContext value={true}>
        <DemoContext value={FRESH}>{children}</DemoContext>
      </StillContext>
    </div>
  );
}

function featured() {
  const order = findOrder('WO-1042');
  if (!order) throw new Error('The landing page needs WO-1042');
  const finding = findingFor(order);
  const facts = factsOf(finding);
  return { order, finding, facts, brief: briefFor(facts, ORDER_STATUS[order.status].label) };
}

const { order: ORDER, finding: FINDING, facts: FACTS, brief: BRIEF } = featured();
const sourceOf = (kind: BriefRow['kind']) => BRIEF.rows.find((row) => row.kind === kind)?.sources[0] ?? '';

/** What stands inside the app frame in the first picture. */
const OrderScreen = () => <OrderView id={ORDER.id} base="" today={TODAY} facts={FACTS} limits={FINDING.limits} />;

/** The app frame around the work order page, cropped at the bottom. */
export function OrderPicture() {
  const { people, current, ...frame } = demoFrame(FRESH.state);
  const nothing = () => undefined;
  return (
    <Picture className="landing-window">
      <Frame
        {...frame}
        at={`/orders/${ORDER.id}`}
        source={{ live: false, name: 'Demo data', action: { label: 'Go live', run: nothing } }}
        profile={{ people, current, onSwitch: nothing, action: { label: 'Reset demo', run: nothing } }}
      >
        <OrderScreen />
      </Frame>
    </Picture>
  );
}

const ALL_FACTS: Facts[] = allFindings().map((finding) => factsOf(finding));

export function TimelinePicture() {
  return (
    <Picture className="landing-shot">
      <div className="card landing-timeline"><Timeline rows={timelineRows(ALL_FACTS)} today={TODAY} /></div>
    </Picture>
  );
}

export function SourcePicture() {
  return (
    <Picture className="landing-shot">
      <SourcePanel sources={[sourceOf('delivery'), sourceOf('note'), sourceOf('rule')]} selected={sourceOf('rule')} />
    </Picture>
  );
}

/** What stands inside the third picture: the first step, with a tag picked but not confirmed. */
const FollowUpStep = () => (
  <FollowUpCard
    facts={FACTS}
    issue={FINDING.summary}
    followUp={null}
    text=""
    me={{ name: PEOPLE.coordinator.name, role: 'coordinator' }}
    coordinator={PEOPLE.coordinator.name}
    supervisor={PEOPLE.supervisor.name}
    sourcing={STILL}
    historyPath="/history"
    picked={FACTS.zoneAssets[0]?.tag}
  />
);

export function FollowUpPicture() {
  return <Picture className="landing-shot landing-steps"><FollowUpStep /></Picture>;
}

/** What each picture shows, for people who cannot see it. */
export const PICTURE_TEXT = {
  order: `The picture shows the work order page for ${ORDER.id}. The question is: ${BRIEF.question} The answer is: ${BRIEF.headline} Below it are the records: ${BRIEF.rows.map((row) => row.title).join('. ')}. Each one has a button that opens its source.`,
  timeline: `The picture shows ${timelineRows(ALL_FACTS).length} purchase orders. ${timelineRows(ALL_FACTS)
    .filter(({ received, expected, required }) => !received && (!expected || expected > required))
    .map(({ item, required, expected }) => `${item}: needed ${formatDate(required)}, ${expected ? `expected ${formatDate(expected)}` : 'no date yet'}.`)
    .join(' ')}`,
  source: `The picture shows the page of the procedure behind one statement, with the clause marked. ${clauseText(sourceOf('rule'))}`,
  followUp: `The picture shows the follow-up for ${ORDER.id}. Zone ${ORDER.zone} has ${FACTS.zoneAssets.map((a) => a.tag).join(' and ')}, and the coordinator chooses the tag before a request can be sent.`,
};

function clauseText(key: string): string {
  const source = resolveSource(key);
  return source.kind === 'clause' ? `${source.document.documentId} revision ${source.document.revision}, clause ${source.clause.number}: “${source.clause.text}”` : '';
}
