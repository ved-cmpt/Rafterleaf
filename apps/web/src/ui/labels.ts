import type { OrderStatus } from '../data/types';
import type { CaseStatus } from '../domain/cases';
import type { Group } from '../domain/report';
import type { FollowUp } from '../domain/workflow';

export const STATUS_LABEL: Record<OrderStatus, string> = {
  waiting_materials: 'Waiting on materials',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  needs_review: 'Needs document review',
  complete: 'Complete',
};

export const FOLLOW_UP_LABEL: Record<FollowUp['state'], string> = {
  needs_input: 'Needs an equipment tag',
  draft: 'Draft',
  submitted: 'Waiting for review',
  returned: 'Returned',
  outdated: 'Out of date',
  unconfirmed: 'Save not confirmed',
  approved: 'Approved',
};

export const CASE_STATUS_LABEL: Record<CaseStatus, string> = {
  answered: 'Answered',
  needs_input: 'Needs your input',
  insufficient_evidence: 'Not enough evidence',
  conflict: 'Conflict',
  unavailable: 'Unavailable',
};

export const GROUP_LABEL: Record<Group, string> = {
  received: 'Received',
  late: 'Forecast late',
  no_date: 'No expected date',
  review: 'Waiting for review',
};
