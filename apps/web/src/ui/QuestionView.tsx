import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { revisionRows, type RevisionFact } from '../domain/brief';
import { CASES, casePath, type GuidedCase } from '../domain/cases';
import { AnswerView, NextStep } from './OrderView';

export const guidedCase = (id: string | undefined) => CASES.find((c) => c.id === id) ?? null;

/** The document and clause behind "What must a delivery follow-up include?" */
export const RULE = { documentId: 'RC-07', clause: 4 };
/** The work order that shows the rule at work. */
export const RULE_ORDER = 'WO-1042';

/** The part of the clause that answers the question, or the whole clause when it is worded differently. */
const requirement = (clause: string) => {
  const what = /must include (?:the )?(.+)$/.exec(clause)?.[1];
  return what ? `The ${what}` : clause;
};

/** The guided question about a procedure, with every revision of it on file. */
export function QuestionView({ guided, base, revisions, order, notice, children }: {
  guided: GuidedCase;
  base: string;
  /** Null until live mode has loaded them. */
  revisions: RevisionFact[] | null;
  order: { id: string; poNumber: string | null; confirmedTag: string | null } | null;
  notice?: ReactNode;
  children?: ReactNode;
}) {
  const current = revisions?.filter((r) => r.isCurrent) ?? [];
  const [used] = current;
  return (
    <AnswerView
      base={base}
      here="Question"
      title={guided.question}
      caseId={guided.id}
      notice={notice}
      brief={revisions && {
        question: guided.question,
        headline: used && current.length === 1 ? requirement(used.text) : 'The records do not name one revision to follow.',
        status: current.length === 1 ? 'answered' : current.length > 1 ? 'conflict' : 'insufficient_evidence',
        rows: revisionRows(revisions),
      }}
      limits={guided.limits}
      next={() => order && (
        <NextStep
          title="See the rule at work"
          text={order.confirmedTag
            ? `${order.id} had ${order.poNumber} but no equipment tag, until a person confirmed ${order.confirmedTag}.`
            : `${order.id} has ${order.poNumber} but no equipment tag, so its follow-up waits for a person.`}
        >
          <Link className="btn primary" to={`${base}/orders/${order.id}`}>Open {order.id}</Link>
        </NextStep>
      )}
    >
      {children}
    </AnswerView>
  );
}

/** The guided questions a page can lead to, apart from its own. */
export const otherCases = (id: GuidedCase['id'], base: string) =>
  CASES.filter((c) => c.id !== id).map((c) => ({
    ...c,
    to: `${base}${casePath(c)}`,
    detail: c.orderId ? `Work order ${c.orderId}` : `Procedure ${RULE.documentId}`,
  }));
