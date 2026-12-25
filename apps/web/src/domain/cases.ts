import { DOCUMENTS, TODAY } from '../data/seed';
import type { Clause, DocumentRevision } from '../data/types';
import { formatFullDate } from './dates';
import { clauseKey, currentRevision, type SourceKey } from './evidence';
import { findingFor, findOrder, followUpRule, noteClaims, type Claim } from './findings';

export type CaseStatus = 'answered' | 'needs_input' | 'insufficient_evidence' | 'conflict' | 'unavailable';

/** One side of a comparison between two revisions. */
export interface Reading {
  document: DocumentRevision;
  clause: Clause;
  key: SourceKey;
  verdict: 'In use' | 'Not used' | 'In effect';
  reason: string;
}

export interface GuidedCase {
  id: 'delivery-1042' | 'revision-rc07' | 'conflict-1048' | 'no-date-1044';
  question: string;
  status: CaseStatus;
  /** The result in a few words. */
  headline: string;
  orderId: string | null;
  claims: Claim[];
  limits: string[];
  readings: Reading[];
}

function finding(id: string) {
  const order = findOrder(id);
  if (!order) throw new Error(`Unknown work order ${id}`);
  return findingFor(order);
}

function clauseOf(document: DocumentRevision, number: number): Clause {
  const clause = document.clauses.find((c) => c.number === number);
  if (!clause) throw new Error(`${document.documentId} revision ${document.revision} has no clause ${number}`);
  return clause;
}

const dateOf = (document: DocumentRevision) => (document.effective ? formatFullDate(document.effective) : 'no date');

function deliveryCase(): GuidedCase {
  const { claims, limits, summary } = finding('WO-1042');
  return {
    id: 'delivery-1042',
    question: 'What is holding up WO-1042?',
    status: 'needs_input',
    headline: `${summary}, and the equipment tag is missing`,
    orderId: 'WO-1042',
    claims,
    limits,
    readings: [],
  };
}

function revisionCase(): GuidedCase {
  const result = currentRevision('RC-07', TODAY);
  if (result.status !== 'current') throw new Error('RC-07 needs one current revision');
  const current = result.revision;
  const previous = DOCUMENTS.find((d) => d.documentId === 'RC-07' && d.revision === current.revision - 1);
  if (!previous) throw new Error('RC-07 needs an earlier revision');
  const now = clauseOf(current, 4);
  const before = clauseOf(previous, 4);
  const rule = followUpRule();
  return {
    id: 'revision-rc07',
    question: 'What must a delivery follow-up include?',
    status: 'answered',
    headline: 'The purchase order number and the equipment tag',
    orderId: null,
    claims: [
      { text: `The receiving procedure says: “${rule.text}”`, sources: [rule.key] },
      {
        text: `Revision ${previous.revision} asked for less, but revision ${current.revision} replaced it on ${dateOf(current)}.`,
        sources: [clauseKey(previous, before), clauseKey(current, now)],
      },
    ],
    limits: ['Which equipment tag belongs to a work order. A person confirms that each time.'],
    readings: [
      {
        document: current,
        clause: now,
        key: clauseKey(current, now),
        verdict: 'In use',
        reason: `Approved, and the latest revision in effect. It started on ${dateOf(current)}.`,
      },
      {
        document: previous,
        clause: before,
        key: clauseKey(previous, before),
        verdict: 'Not used',
        reason: `It was approved and started on ${dateOf(previous)}, but revision ${current.revision} has replaced it. Following it would leave out the equipment tag.`,
      },
    ],
  };
}

function conflictCase(): GuidedCase {
  const result = currentRevision('ST-09', TODAY);
  if (result.status !== 'conflict') throw new Error('ST-09 needs two current revisions');
  const readings = result.revisions.map((document): Reading => {
    const clause = clauseOf(document, 2);
    return {
      document,
      clause,
      key: clauseKey(document, clause),
      verdict: 'In effect',
      reason: `Approved, and in effect since ${dateOf(document)}.`,
    };
  });
  const [first] = result.revisions;
  return {
    id: 'conflict-1048',
    question: 'Where should the spare seal kits for WO-1048 be stored?',
    status: 'conflict',
    headline: 'Two current instructions disagree',
    orderId: 'WO-1048',
    claims: [
      {
        text: `ST-09 revisions ${result.revisions.map((d) => d.revision).join(' and ')} are both approved, both took effect on ${first ? dateOf(first) : 'the same day'}, and name different places.`,
        sources: readings.map((r) => r.key),
      },
      ...noteClaims('WO-1048'),
    ],
    limits: finding('WO-1048').limits,
    readings,
  };
}

function noDateCase(): GuidedCase {
  const { claims, limits } = finding('WO-1044');
  const rule = followUpRule().key;
  return {
    id: 'no-date-1044',
    question: 'When will the valve actuator for WO-1044 arrive?',
    status: 'insufficient_evidence',
    headline: 'The records do not give a date',
    orderId: 'WO-1044',
    claims: claims.filter((c) => !c.sources.includes(rule)),
    limits: [...limits, 'How late it will be. Without an expected date the gap is unknown, not zero.'],
    readings: [],
  };
}

export const CASES: readonly GuidedCase[] = [deliveryCase(), revisionCase(), conflictCase(), noDateCase()];

/** WO-1042 is worked through on its own page, with the follow-up. The others have a case page. */
export const casePath = (c: GuidedCase) => (c.id === 'delivery-1042' ? '/orders/WO-1042' : `/cases/${c.id}`);
