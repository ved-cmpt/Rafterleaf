import type { OrderStatus } from '../data/types';
import type { BriefRow, FactKind } from '../domain/brief';
import type { CaseStatus } from '../domain/cases';
import type { Group } from '../domain/report';
import type { FollowUp } from '../domain/workflow';
import type { Status } from './Chip';
import {
  BookOpen,
  Calendar,
  CalendarX,
  Check,
  CircleCheckBig,
  CircleQuestion,
  CircleX,
  ClipboardList,
  Clock,
  FileText,
  FileWarning,
  GitCompare,
  PackageCheck,
  PenLine,
  RotateCcw,
  StickyNote,
  Tag,
  TriangleAlert,
  Truck,
  Wrench,
  type Icon,
} from './icons';

export const ORDER_STATUS: Record<OrderStatus, Status> = {
  waiting_materials: { tone: 'amber', label: 'Waiting on materials', icon: Truck },
  scheduled: { tone: 'grey', label: 'Scheduled', icon: Calendar },
  in_progress: { tone: 'blue', label: 'In progress', icon: Wrench },
  needs_review: { tone: 'blue', label: 'Needs review', icon: FileWarning },
  complete: { tone: 'green', label: 'Complete', icon: CircleCheckBig },
};

export const FOLLOW_UP_STATUS: Record<FollowUp['state'], Status> = {
  needs_input: { tone: 'amber', label: 'Needs a tag', icon: CircleQuestion },
  draft: { tone: 'grey', label: 'Draft', icon: PenLine },
  submitted: { tone: 'amber', label: 'Waiting', icon: Clock },
  returned: { tone: 'amber', label: 'Sent back', icon: RotateCcw },
  outdated: { tone: 'red', label: 'Out of date', icon: TriangleAlert },
  unconfirmed: { tone: 'amber', label: 'Not confirmed', icon: CircleQuestion },
  approved: { tone: 'green', label: 'Approved', icon: Check },
};

export const CASE_STATUS: Record<CaseStatus, Status> = {
  answered: { tone: 'green', label: 'Answered', icon: Check },
  needs_input: { tone: 'amber', label: 'Needs input', icon: CircleQuestion },
  insufficient_evidence: { tone: 'amber', label: 'Not enough evidence', icon: CalendarX },
  conflict: { tone: 'red', label: 'Conflict', icon: GitCompare },
  unavailable: { tone: 'grey', label: 'Unavailable', icon: CircleX },
};

export const GROUP_STATUS: Record<Group, Status> = {
  late: { tone: 'red', label: 'Expected late', icon: TriangleAlert },
  no_date: { tone: 'amber', label: 'No date', icon: CalendarX },
  review: { tone: 'blue', label: 'Needs review', icon: FileWarning },
  received: { tone: 'green', label: 'Received this week', icon: PackageCheck },
};

export const ROW_ICON: Record<BriefRow['kind'], Icon> = {
  delivery: Truck,
  no_date: CalendarX,
  received: PackageCheck,
  tag: Tag,
  tag_confirmed: Tag,
  note: StickyNote,
  rule: BookOpen,
  document: FileText,
  old_document: GitCompare,
  order: ClipboardList,
};

const days = (n: number) => `${Math.abs(n)} ${Math.abs(n) === 1 ? 'day' : 'days'}`;

/** What the records show about an order's delivery or document. `gap` is days after the required date. */
export function kindStatus(kind: FactKind, gap: number | null): Status {
  switch (kind) {
    case 'late_forecast':
      return { tone: 'red', label: `${days(gap ?? 0)} late`, icon: TriangleAlert };
    case 'no_expected_date':
      return { tone: 'amber', label: 'No date', icon: CalendarX };
    case 'on_forecast':
      return { tone: 'blue', label: 'On time', icon: Truck };
    case 'received':
      return { tone: 'green', label: 'Received', icon: PackageCheck };
    case 'received_late':
      return { tone: 'grey', label: `Received ${days(gap ?? 0)} late`, icon: PackageCheck };
    case 'document_conflict':
      return { tone: 'red', label: 'Conflict', icon: GitCompare };
    case 'document_review':
    case 'document_not_approved':
      return { tone: 'amber', label: 'Draft document', icon: FileWarning };
    case 'document_current':
      return { tone: 'green', label: 'Approved document', icon: FileText };
    case 'no_records':
      return { tone: 'grey', label: 'No records', icon: CircleQuestion };
  }
}

/** The group names alone, for the CSV file. */
export const GROUP_LABEL: Record<Group, string> = {
  late: GROUP_STATUS.late.label,
  no_date: GROUP_STATUS.no_date.label,
  review: GROUP_STATUS.review.label,
  received: GROUP_STATUS.received.label,
};
