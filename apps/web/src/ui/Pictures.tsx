import type { ReactNode } from 'react';
import { TODAY } from '../data/seed';
import { briefFor, factsOf, type BriefRow, type Facts } from '../domain/brief';
import { formatDate } from '../domain/dates';
import { resolveSource } from '../domain/evidence';
import { allFindings, findingFor, findOrder } from '../domain/findings';
import { initialState, reduce } from '../domain/workflow';
import { AnswerHead, FactRows } from './AnswerCard';
import { StatusChip } from './Chip';
import type { Sourcing } from './Citation';
import { DemoContext } from './demo';
import { Frame } from './Frame';
import { ORDER_STATUS } from './labels';
import { Page } from './Page';
import { RequestBox } from './Request';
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
  const facts = factsOf(findingFor(order));
  return { order, facts, brief: briefFor(facts, ORDER_STATUS[order.status].label) };
}

const { order: ORDER, facts: FACTS, brief: BRIEF } = featured();
const SOURCES = [...new Set(BRIEF.rows.flatMap((row) => row.sources))];
const sourceOf = (kind: BriefRow['kind']) => BRIEF.rows.find((row) => row.kind === kind)?.sources[0] ?? '';

/** What stands inside the app frame in the first picture. */
function OrderScreen() {
  const [first = ''] = SOURCES;
  return (
    <Page title={ORDER.title} chip={<StatusChip status={ORDER_STATUS[ORDER.status]} />}>
      <div className="split">
        <section className="card answer">
          <AnswerHead asked={BRIEF.question} headline={BRIEF.headline} status={BRIEF.status} />
          <FactRows rows={BRIEF.rows} {...STILL} selected={first} />
        </section>
        <SourcePanel sources={SOURCES} selected={first} />
      </div>
    </Page>
  );
}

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

const TAG = FACTS.zoneAssets[0]?.tag ?? '';

/** What stands inside the third picture. */
function FollowUpCard() {
  const state = (['start', 'confirm_tag'] as const).reduce((s, type) => reduce(s, { type, orderId: ORDER.id, tag: TAG }), FRESH.state);
  const followUp = state.followUps[ORDER.id];
  return (
    <section className="card pad">
      <h2>Ask receiving to confirm the date</h2>
      <RequestBox facts={[['Purchase order', ORDER.poNumber], ['Equipment tag', followUp?.equipmentTag]]}>{followUp?.request}</RequestBox>
      <div className="act"><button type="button" className="btn primary">Submit for approval</button></div>
    </section>
  );
}

export function FollowUpPicture() {
  return <Picture className="landing-shot landing-steps"><FollowUpCard /></Picture>;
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
