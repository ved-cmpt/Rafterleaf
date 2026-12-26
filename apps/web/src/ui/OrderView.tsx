import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { IsoDate } from '../data/types';
import { briefFor, caseFor, tagOf, type Brief, type Facts } from '../domain/brief';
import type { CaseStatus } from '../domain/cases';
import { formatDate } from '../domain/dates';
import { runPath } from '../domain/runs';
import { PRODUCT_NAME } from '../product';
import { AnswerHead, FactRows, Limits } from './AnswerCard';
import { StatusChip, Tile } from './Chip';
import type { Sourcing } from './Citation';
import { DateTrack } from './DateTrack';
import { Bot, ChevronRight, CircleQuestion } from './icons';
import { CASE_STATUS, ORDER_STATUS } from './labels';
import { Page } from './Page';
import { WithSources } from './WithSources';

/*
 * One question with its answer, its records and the next step. Work orders and guided questions
 * use it, in the demo, in live mode and in the pictures on the landing page, so it reads nothing
 * but its props.
 */
export function AnswerView({ base, here, title, tabTitle = title, chip, caseId, facts, notice, brief, track, limits = [], next, children }: {
  /** "/live" or "". */
  base: string;
  /** The last part of the breadcrumb. */
  here: string;
  title: string;
  /** For the browser tab, when it says more than the heading. */
  tabTitle?: string;
  chip?: ReactNode;
  /** The guided question that has a recorded AI run. */
  caseId?: string;
  facts?: ReactNode;
  /** Loading and failures, above the answer. */
  notice?: ReactNode;
  /** Null while there is nothing to show yet. */
  brief: Brief | null;
  track?: ReactNode;
  limits?: string[];
  /** The next step, under the answer. */
  next?: (sourcing: Sourcing) => ReactNode;
  children?: ReactNode;
}) {
  const sources = [...new Set(brief?.rows.flatMap((r) => r.sources))];
  return (
    <Page
      title={tabTitle}
      heading={title}
      crumb={<><Link to={`${base}/orders`}>Work orders</Link><ChevronRight /><span aria-current="page">{here}</span></>}
      chip={chip}
      actions={caseId && <Link className="btn small" to={`${base}${runPath(caseId)}`}><Bot />See the AI answer</Link>}
    >
      {facts}
      {notice}
      {brief && (
        <WithSources sources={sources} initial={sources[0] ?? ''}>
          {(sourcing) => (
            <>
              <section className="card answer order-answer">
                <AnswerHead asked={brief.question} headline={brief.headline} status={brief.status} />
                {track}
                <FactRows rows={brief.rows} {...sourcing} />
                <Limits limits={limits} />
              </section>
              {next?.(sourcing)}
            </>
          )}
        </WithSources>
      )}
      {children}
    </Page>
  );
}

export interface OrderViewProps {
  id: string;
  base: string;
  today: IsoDate;
  /** Null until live mode has loaded the order. */
  facts: Facts | null;
  limits: string[];
  notice?: ReactNode;
  /** The follow-up card, for an order that can have one. */
  followUp?: (sourcing: Sourcing) => ReactNode;
  children?: ReactNode;
}

const GAP_UNKNOWN = 'How late it will be. Without an expected date the gap is unknown, not zero.';

/** A work order as its records show it. */
export function OrderView({ id, base, today, facts, limits, followUp, ...rest }: OrderViewProps) {
  const status = facts && ORDER_STATUS[facts.order.status];
  return (
    <AnswerView
      {...rest}
      base={base}
      here={id}
      title={facts?.order.title ?? id}
      tabTitle={facts ? `${id} ${facts.order.title}` : id}
      chip={status && <StatusChip status={status} />}
      caseId={caseFor(id)?.id}
      facts={facts && <OrderFacts facts={facts} />}
      brief={facts && status && briefFor(facts, status.label)}
      track={facts && <DateTrack facts={facts} today={today} />}
      limits={facts?.kind === 'no_expected_date' ? [...new Set([...limits, GAP_UNKNOWN])] : limits}
      next={(sourcing) => (
        <>
          {followUp?.(sourcing)}
          {facts?.kind === 'document_conflict' && <Decide facts={facts} />}
        </>
      )}
    />
  );
}

function OrderFacts({ facts }: { facts: Facts }) {
  const { id, zone, planned, poNumber } = facts.order;
  const tag = tagOf(facts);
  return (
    <dl className="order-facts">
      <div><dt>Work order</dt><dd>{id}</dd></div>
      <div><dt>Zone</dt><dd>{zone}</dd></div>
      <div><dt>Planned</dt><dd>{formatDate(planned)}</dd></div>
      <div><dt>Purchase order</dt><dd>{poNumber ?? 'None'}</dd></div>
      <div><dt>Equipment</dt><dd className={tag ? undefined : 'missing'}>{tag ?? 'Missing'}</dd></div>
    </dl>
  );
}

export function NextStep({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <section className="card order-next">
      <h2>{title}</h2>
      <p>{text}</p>
      {children}
    </section>
  );
}

/** Offers no choice, because the records do not say who is right. */
const Decide = ({ facts: { order, document } }: { facts: Facts }) => (
  <NextStep
    title="A person needs to decide"
    text={`Ask whoever approves ${order.documentId} (${document?.title}) to withdraw one revision or issue a new one. ${PRODUCT_NAME} does not choose.`}
  />
);

/** The other guided questions, each with the kind of result it leads to when that is known. */
export function OtherQuestions({ questions }: { questions: { to: string; question: string; detail: string; status?: CaseStatus }[] }) {
  return (
    <section className="card order-questions">
      <div className="card-head"><h2>Other questions</h2></div>
      <ul className="links">
        {questions.map(({ to, question, detail, status }) => (
          <li key={to}>
            <Link to={to}>
              <Tile tone="grey" icon={CircleQuestion} />
              <div><b>{question}</b><span>{detail}</span></div>
              {status ? <StatusChip status={CASE_STATUS[status]} /> : <ChevronRight />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
