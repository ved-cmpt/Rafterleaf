import type { OrderStatus } from '../data/types';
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
  approved: 'Approved',
};
