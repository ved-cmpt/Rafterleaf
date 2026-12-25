// Written by scripts/api-types.mjs from server/openapi.json. Do not edit: run npm run api:types.

export interface AssetOut {
  tag: string;
  zone: string;
  description: string;
  source: string;
}

export interface ChangeOut {
  field: string;
  submitted: string | null;
  current: string | null;
}

export interface ClaimOut {
  text: string;
  sources: string[];
}

export interface ClauseOut {
  documentId: string;
  title: string;
  revision: number;
  approval: 'approved' | 'draft' | 'withdrawn';
  effective: string | null;
  page: number;
  number: number;
  text: string;
  isCurrent: boolean;
  source: string;
}

export interface DecideIn {
  version: number;
  outcome: 'approved' | 'returned';
  /** Needed when returning a follow-up. */
  reason?: string | null;
}

export interface DecisionOut {
  version: number;
  outcome: 'approved' | 'returned';
  reason: string | null;
  decidedBy: string;
  decidedAt: string;
}

export interface DeliveryOut {
  poNumber: string;
  item: string;
  shortName: string;
  required: string;
  expected: string | null;
  received: string | null;
  source: string;
}

export interface DeliveryStatus {
  status: 'pending' | 'delivered' | 'failed' | 'not_connected';
  attempts: number;
  reference: string | null;
  lastError: string | null;
}

export interface DocumentOut {
  documentId: string;
  title: string;
  status: 'answered' | 'needs_input' | 'insufficient_evidence' | 'conflict' | 'unavailable';
  revisions: RevisionOut[];
}

export interface EditIn {
  expectedEdit: number;
  equipmentTag?: string | null;
  request?: string | null;
}

export interface ErrorOut {
  code: string;
  message: string;
  traceId: string;
  fields: FieldProblem[];
}

export interface EventOut {
  sequence: number;
  /** Demo time, one minute for each step. */
  at: string;
  recordedAt: string;
  actorId: string;
  actor: string;
  action: string;
  orderId: string | null;
  version: number | null;
  result: 'accepted' | 'refused' | 'failed';
  detail: string | null;
  traceId: string;
}

export interface EvidenceOut {
  key: string;
  label: string;
  record: OrderOut | DeliveryOut | AssetOut | NoteOut | ClauseOut;
  kind: 'order' | 'delivery' | 'asset' | 'note' | 'clause';
}

export interface ExpectedEdit {
  expectedEdit: number;
}

export interface FieldProblem {
  field: string;
  message: string;
}

export interface FindingOut {
  status: 'answered' | 'needs_input' | 'insufficient_evidence' | 'conflict' | 'unavailable';
  kind: 'late_forecast' | 'no_expected_date' | 'on_forecast' | 'received' | 'received_late' | 'document_current' | 'document_conflict' | 'document_not_approved' | 'no_records';
  summary: string;
  forecastVariance: number | null;
  actualVariance: number | null;
  claims: ClaimOut[];
  limits: string[];
  missing: string[];
  canFollowUp: boolean;
}

export interface FindingSummary {
  status: 'answered' | 'needs_input' | 'insufficient_evidence' | 'conflict' | 'unavailable';
  kind: 'late_forecast' | 'no_expected_date' | 'on_forecast' | 'received' | 'received_late' | 'document_current' | 'document_conflict' | 'document_not_approved' | 'no_records';
  summary: string;
  forecastVariance: number | null;
  actualVariance: number | null;
}

export interface FollowUpList {
  items: FollowUpOut[];
}

export interface FollowUpOut {
  orderId: string;
  state: 'needs_input' | 'draft' | 'submitted' | 'returned' | 'approved';
  edit: number;
  equipmentTag: string | null;
  request: string;
  missing: string[];
  createdBy: string;
  recordId: string | null;
  canDecide: boolean;
  evidenceChanges: ChangeOut[];
  versions: VersionOut[];
  decisions: DecisionOut[];
  delivery: DeliveryStatus | null;
}

export interface HealthOut {
  status?: 'ok';
}

export interface HistoryOut {
  items: EventOut[];
  nextCursor: string | null;
}

export interface NewSessionOut {
  label?: string;
  persona: PersonaOut;
  personas: PersonaOut[];
  project: ProjectOut;
  expiresAt: string;
  token: string;
}

export interface NoteOut {
  id: string;
  orderId: string;
  date: string;
  text: string;
  source: string;
}

export interface OrderDetail {
  order: OrderOut;
  delivery: DeliveryOut | null;
  finding: FindingOut;
  /** Field notes as written. They are records, not instructions. */
  notes: NoteOut[];
  /** The equipment tags a person can choose from. */
  zoneAssets: AssetOut[];
}

export interface OrderListItem {
  id: string;
  title: string;
  zone: string;
  status: 'waiting_materials' | 'scheduled' | 'in_progress' | 'needs_review' | 'complete';
  poNumber: string | null;
  equipmentTag: string | null;
  documentId: string | null;
  planned: string;
  source: string;
  finding: FindingSummary;
}

export interface OrderOut {
  id: string;
  title: string;
  zone: string;
  status: 'waiting_materials' | 'scheduled' | 'in_progress' | 'needs_review' | 'complete';
  poNumber: string | null;
  equipmentTag: string | null;
  documentId: string | null;
  planned: string;
  source: string;
}

export interface OrderPage {
  items: OrderListItem[];
  nextCursor: string | null;
}

export interface PersonaIn {
  personId: string;
}

export interface PersonaOut {
  id: string;
  name: string;
  role: 'viewer' | 'coordinator' | 'supervisor' | 'auditor';
}

export interface ProjectOut {
  id: string;
  name: string;
  today: string;
}

export interface ReportLine {
  count: number;
  orderIds: string[];
  sources: string[];
}

export interface ReportOut {
  weekStart: string;
  weekEnd: string;
  asOf: string;
  received: ReportLine;
  forecastLate: ReportLine;
  noExpectedDate: ReportLine;
  waitingForReview: ReportLine;
}

export interface RevisionOut {
  revision: number;
  approval: 'approved' | 'draft' | 'withdrawn';
  effective: string | null;
  isCurrent: boolean;
  notUsedBecause: string | null;
  clauses: ClauseOut[];
}

export interface SearchHit {
  documentId: string;
  title: string;
  revision: number;
  approval: 'approved' | 'draft' | 'withdrawn';
  effective: string | null;
  page: number;
  number: number;
  text: string;
  isCurrent: boolean;
  source: string;
  /** True when two current revisions disagree. A person has to decide. */
  contested: boolean;
}

export interface SearchOut {
  method?: 'keyword';
  label?: string;
  items: SearchHit[];
}

export interface SessionOut {
  label?: string;
  persona: PersonaOut;
  personas: PersonaOut[];
  project: ProjectOut;
  expiresAt: string;
}

export interface StartIn {
  orderId: string;
}

export interface VersionOut {
  number: number;
  poNumber: string;
  equipmentTag: string;
  issue: string;
  request: string;
  sources: string[];
  submittedBy: string;
  submittedAt: string;
}

/** Every route under /api/v1, with what it takes and what it returns. */
export interface Routes {
  'POST /demo/sessions': { body: undefined; reply: NewSessionOut };
  'GET /session': { body: undefined; reply: SessionOut };
  'DELETE /session': { body: undefined; reply: undefined };
  'PUT /session/persona': { body: PersonaIn; reply: SessionOut };
  'GET /projects': { body: undefined; reply: ProjectOut[] };
  'GET /orders': { body: undefined; reply: OrderPage };
  'GET /orders/{order_id}': { body: undefined; reply: OrderDetail };
  'GET /evidence/{source_key}': { body: undefined; reply: EvidenceOut };
  'GET /documents/search': { body: undefined; reply: SearchOut };
  'GET /documents/{document_id}': { body: undefined; reply: DocumentOut };
  'GET /reports/weekly': { body: undefined; reply: ReportOut };
  'GET /follow-ups': { body: undefined; reply: FollowUpList };
  'POST /follow-ups': { body: StartIn; reply: FollowUpOut };
  'GET /review-queue': { body: undefined; reply: FollowUpList };
  'GET /follow-ups/{order_id}': { body: undefined; reply: FollowUpOut };
  'PATCH /follow-ups/{order_id}': { body: EditIn; reply: FollowUpOut };
  'POST /follow-ups/{order_id}/submit': { body: ExpectedEdit; reply: FollowUpOut };
  'POST /follow-ups/{order_id}/revise': { body: ExpectedEdit; reply: FollowUpOut };
  'POST /follow-ups/{order_id}/decision': { body: DecideIn; reply: FollowUpOut };
  'POST /follow-ups/{order_id}/delivery/retry': { body: undefined; reply: FollowUpOut };
  'GET /history': { body: undefined; reply: HistoryOut };
}
