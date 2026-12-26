import { DOCUMENTS, NOTES, TODAY } from '../data/seed';
import type { DocumentRevision, OrderStatus } from '../data/types';
import { CASES, type CaseStatus, type GuidedCase } from './cases';
import { dayCount, daysBetween, formatDate } from './dates';
import { assetKey, clauseKey, currentRevision, deliveryKey, noteKey, orderKey, type SourceKey } from './evidence';
import { assetsInZone, followUpRule, type Finding, type FindingKind } from './findings';

/*
 * The short version of a finding: one bold line and one quiet line for each record. It reads the
 * same facts from the built-in records and from the API, and decides nothing itself.
 */

export type Tone = 'red' | 'amber' | 'blue' | 'green' | 'grey';

/** The API's kinds, plus the built-in name for an unapproved document. */
export type FactKind = FindingKind | 'document_current' | 'document_not_approved' | 'no_records';

export interface RevisionFact {
  revision: number;
  approval: DocumentRevision['approval'];
  effective: string | null;
  isCurrent: boolean;
  text: string;
  source: SourceKey;
}

export interface Facts {
  order: {
    id: string;
    title: string;
    zone: string;
    status: OrderStatus;
    poNumber: string | null;
    equipmentTag: string | null;
    documentId: string | null;
    planned: string;
    source: SourceKey;
  };
  kind: FactKind;
  delivery: { item: string; shortName: string; required: string; expected: string | null; received: string | null; source: SourceKey } | null;
  document: { title: string; revisions: RevisionFact[] } | null;
  notes: { id: string; date: string; text: string; source: SourceKey }[];
  zoneAssets: { tag: string; description: string; source: SourceKey }[];
  /** The clause that says what a follow-up needs, when the order can have one. */
  rule: SourceKey | null;
  /** The tag a person confirmed in the follow-up. The work order itself stays blank. */
  confirmedTag: string | null;
}

export interface BriefRow {
  kind: 'delivery' | 'tag' | 'tag_confirmed' | 'no_date' | 'received' | 'note' | 'rule' | 'document' | 'old_document' | 'order';
  tone: Tone;
  title: string;
  detail: string;
  sources: SourceKey[];
}

export interface Brief {
  question: string;
  headline: string;
  status: CaseStatus;
  rows: BriefRow[];
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const countWord = (n: number) => WORDS[n] ?? String(n);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const days = (n: number) => `${Math.abs(n)} ${Math.abs(n) === 1 ? 'day' : 'days'}`;

/** "pump" when every choice is one, and "asset" otherwise. */
export const assetWord = (choices: { description: string }[]) =>
  choices.length > 0 && choices.every((c) => /\bpump\b/i.test(c.description)) ? 'pump' : 'asset';

export const tagOf = ({ order, confirmedTag }: Facts) => order.equipmentTag ?? confirmedTag;

/** Days between the required date and the forecast or the receipt. Null when unknown. */
export function gapOf({ delivery }: Pick<Facts, 'delivery'>): number | null {
  const end = delivery?.received ?? delivery?.expected;
  return delivery && end ? daysBetween(delivery.required, end) : null;
}

/** A note is quoted, never summarised: its first sentence, then the rest beside its date. */
function noteRow({ date, text, source }: Facts['notes'][number], tone: Tone): BriefRow {
  const [, first = text, rest = ''] = /^(.+?[.?!])(?:\s+(.+))?$/s.exec(text) ?? [];
  return {
    kind: 'note',
    tone,
    title: `“${first}”`,
    detail: `${rest && `“${rest}” `}Field note, ${formatDate(date)}`,
    sources: [source],
  };
}

const inEffect = ({ approval, effective }: RevisionFact) => {
  if (approval !== 'approved') return approval === 'draft' ? 'Draft, not approved' : 'Withdrawn';
  return effective ? `Approved, in effect since ${formatDate(effective)}` : 'Approved, with no date';
};

function deliveryRow(delivery: NonNullable<Facts['delivery']>): BriefRow {
  const { required, expected, received, source } = delivery;
  const gap = gapOf({ delivery }) ?? 0;
  const needed = `needed ${formatDate(required)}`;
  if (received) {
    return {
      kind: 'received',
      tone: gap > 0 ? 'grey' : 'green',
      title: `Received ${formatDate(received)}, ${needed}`,
      detail: gap === 0 ? 'On the day it was needed' : `${capital(dayCount(gap))} ${gap > 0 ? 'late' : 'early'}`,
      sources: [source],
    };
  }
  if (!expected) {
    return { kind: 'no_date', tone: 'amber', title: `${capital(needed)}, no expected date`, detail: 'Nothing received yet', sources: [source] };
  }
  return {
    kind: 'delivery',
    tone: gap > 0 ? 'red' : 'blue',
    title: `Expected ${formatDate(expected)}, ${needed}`,
    detail: 'Nothing received yet',
    sources: [source],
  };
}

function tagRow(facts: Facts, statusLabel: string): BriefRow {
  const { order, zoneAssets, confirmedTag } = facts;
  if (order.equipmentTag) {
    return { kind: 'tag', tone: 'grey', title: `Equipment tag ${order.equipmentTag}`, detail: statusLabel, sources: [order.source] };
  }
  const asset = zoneAssets.find((a) => a.tag === confirmedTag);
  if (asset) {
    return {
      kind: 'tag_confirmed',
      tone: 'green',
      title: `Equipment tag ${asset.tag} is confirmed`,
      detail: 'Chosen by a person. The order itself is still blank',
      sources: [asset.source, order.source],
    };
  }
  const n = zoneAssets.length;
  return {
    kind: 'tag',
    tone: 'red',
    title: 'No equipment tag on the order',
    detail: `Zone ${order.zone} has ${countWord(n)} ${assetWord(zoneAssets)}${n === 1 ? '' : 's'}`,
    sources: [order.source],
  };
}

function headlineOf(facts: Facts): string {
  const { kind, delivery, document } = facts;
  const tag = tagOf(facts);
  const gap = gapOf(facts) ?? 0;
  switch (kind) {
    case 'late_forecast': {
      const late = `The ${delivery?.item.toLowerCase()} is expected ${dayCount(gap)} late`;
      if (!tag) return `${late}, and the equipment tag is missing.`;
      return facts.order.equipmentTag ? `${late}.` : `${late}. Equipment tag ${tag} is confirmed.`;
    }
    case 'no_expected_date':
      return 'The records do not give a date.';
    case 'document_conflict':
      return `${capital(countWord(document?.revisions.filter((r) => r.isCurrent).length ?? 2))} approved instructions disagree. Someone has to choose.`;
    case 'document_review':
    case 'document_not_approved':
      return document ? `The ${document.title.toLowerCase()} is still a draft.` : 'No approved document is on file.';
    case 'document_current':
      return `${document?.title ?? 'The document'} is approved.`;
    case 'on_forecast':
      return `The ${delivery?.shortName} is expected on time, ${formatDate(delivery?.expected ?? TODAY)}.`;
    case 'received':
      return `The ${delivery?.shortName} arrived on ${formatDate(delivery?.received ?? TODAY)}.`;
    case 'received_late':
      return `The ${delivery?.shortName} arrived on ${formatDate(delivery?.received ?? TODAY)}, ${dayCount(gap)} late.`;
    case 'no_records':
      return 'No other record mentions this order.';
  }
}

/** The status and the headline read the same tag, so they cannot disagree. */
function statusOf(facts: Facts): CaseStatus {
  switch (facts.kind) {
    case 'late_forecast':
      return tagOf(facts) ? 'answered' : 'needs_input';
    case 'document_conflict':
      return 'conflict';
    case 'no_expected_date':
    case 'document_review':
    case 'document_not_approved':
    case 'no_records':
      return 'insufficient_evidence';
    default:
      return 'answered';
  }
}

export const caseFor = (orderId: string): GuidedCase | null => CASES.find((c) => c.orderId === orderId) ?? null;

function questionOf({ order, kind }: Facts): string {
  const guided = caseFor(order.id);
  if (guided) return guided.question;
  return kind === 'document_review' || kind === 'document_not_approved' ? `What does ${order.id} need?` : `What is the status of ${order.id}?`;
}

export const needsPerson = (kind: FactKind) =>
  ['late_forecast', 'no_expected_date', 'document_review', 'document_not_approved', 'document_conflict'].includes(kind);

export function briefFor(facts: Facts, statusLabel: string): Brief {
  const { order, kind, delivery, document, notes, rule } = facts;
  const rows: BriefRow[] = [];
  if (delivery) rows.push(deliveryRow(delivery), tagRow(facts, statusLabel));
  const drafts = kind === 'document_review' || kind === 'document_not_approved';
  for (const r of document?.revisions.filter((d) => d.isCurrent || drafts) ?? []) {
    rows.push({
      kind: 'document',
      tone: kind === 'document_conflict' ? 'red' : r.isCurrent ? 'green' : 'amber',
      title: drafts ? 'No approved document on file' : `Revision ${r.revision}: “${r.text}”`,
      detail: drafts ? `${order.documentId}, revision ${r.revision}. ${inEffect(r)}` : inEffect(r),
      sources: [r.source],
    });
  }
  if (rows.length === 0) {
    rows.push({ kind: 'order', tone: 'grey', title: `${order.id} is on the work order list`, detail: statusLabel, sources: [order.source] });
  }
  rows.push(...notes.map((n) => noteRow(n, needsPerson(kind) && !drafts ? 'amber' : 'grey')));
  if (rule) {
    const clause = /^(.+)@(\d+):p\d+:c(\d+)$/.exec(rule);
    rows.push({
      kind: 'rule',
      tone: 'grey',
      title: 'A follow-up must name the PO and the tag',
      detail: clause ? `${clause[1]} revision ${clause[2]}, clause ${clause[3]}` : rule,
      sources: [rule],
    });
  }
  return { question: questionOf(facts), headline: headlineOf(facts), status: statusOf(facts), rows };
}

/** Which revision of a procedure is used, for a question that is not about one work order. */
export function revisionRows(revisions: RevisionFact[]): BriefRow[] {
  const current = revisions.find((r) => r.isCurrent);
  return [...revisions]
    .sort((a, b) => b.revision - a.revision)
    .map((r) => ({
      kind: r.isCurrent ? 'document' : 'old_document',
      tone: r.isCurrent ? 'green' : 'grey',
      title: r.isCurrent
        ? `Revision ${r.revision} is in use${r.effective ? ` since ${formatDate(r.effective)}` : ''}`
        : `Revision ${r.revision} is not used${current?.effective ? `, replaced on ${formatDate(current.effective)}` : ''}`,
      detail: `“${r.text}”`,
      sources: [r.source],
    }));
}

/** One line in the "Start here" list. */
export interface AttentionItem {
  orderId: string;
  kind: FactKind;
  title: string;
  detail: string;
}

const URGENCY: FactKind[] = ['late_forecast', 'document_conflict', 'no_expected_date', 'document_review', 'document_not_approved'];

function attention(facts: Facts): AttentionItem {
  const { order, kind, delivery, document } = facts;
  const item = (title: string, detail: string) => ({ orderId: order.id, kind, title, detail: `${order.id}, ${detail}` });
  switch (kind) {
    case 'late_forecast':
      return item(`${delivery?.item} is expected ${days(gapOf(facts) ?? 0)} late`, tagOf(facts) ? `equipment tag ${tagOf(facts)}` : 'equipment tag missing');
    case 'no_expected_date':
      return item(`${delivery?.item} has no delivery date`, `needed ${formatDate(delivery?.required ?? order.planned)}`);
    case 'document_conflict':
      return item(document ? `Two ${document.title.toLowerCase()} instructions disagree` : 'Two approved instructions disagree', order.title.toLowerCase());
    default:
      return item(document ? `${document.title} is still a draft` : 'The document on file is still a draft', 'needs approval');
  }
}

/** Everything that needs a person, most urgent first. */
export const startHere = (all: Facts[]): AttentionItem[] =>
  URGENCY.flatMap((kind) => all.filter((f) => f.kind === kind).sort((a, b) => (gapOf(b) ?? 0) - (gapOf(a) ?? 0))).map(attention);

/** The built-in revisions of a document, with one clause each. */
export function revisionFacts(documentId: string, clauseNumber?: number): RevisionFact[] {
  const result = currentRevision(documentId, TODAY);
  const used = result.status === 'conflict' ? result.revisions : result.status === 'current' ? [result.revision] : [];
  return DOCUMENTS.filter((d) => d.documentId === documentId).flatMap((d) => {
    const clause = clauseNumber ? d.clauses.find((c) => c.number === clauseNumber) : d.clauses[0];
    return clause
      ? [{ revision: d.revision, approval: d.approval, effective: d.effective, isCurrent: used.includes(d), text: clause.text, source: clauseKey(d, clause) }]
      : [];
  });
}

/** The facts behind a built-in finding. */
export function factsOf({ order, delivery, kind, canFollowUp }: Finding, confirmedTag: string | null = null): Facts {
  return {
    order: { ...order, source: orderKey(order.id) },
    kind,
    delivery: delivery && { ...delivery, source: deliveryKey(delivery) },
    document: order.documentId
      ? { title: DOCUMENTS.find((d) => d.documentId === order.documentId)?.title ?? order.documentId, revisions: revisionFacts(order.documentId) }
      : null,
    notes: NOTES.filter((n) => n.orderId === order.id).map((n) => ({ ...n, source: noteKey(n.id) })),
    zoneAssets: assetsInZone(order.zone).map((a) => ({ ...a, source: assetKey(a.tag) })),
    rule: canFollowUp ? followUpRule().key : null,
    confirmedTag,
  };
}
