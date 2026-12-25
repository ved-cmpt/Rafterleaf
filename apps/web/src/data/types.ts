/** Date-only value, YYYY-MM-DD. */
export type IsoDate = string;

export type OrderStatus = 'waiting_materials' | 'scheduled' | 'in_progress' | 'needs_review' | 'complete';

export interface WorkOrder {
  id: string;
  title: string;
  zone: 'A' | 'B' | 'C';
  status: OrderStatus;
  poNumber: string | null;
  equipmentTag: string | null;
  documentId: string | null;
  planned: IsoDate;
}

export interface Delivery {
  poNumber: string;
  item: string;
  /** Short name used in sentences. */
  shortName: string;
  required: IsoDate;
  expected: IsoDate | null;
  received: IsoDate | null;
  /** Record version in the source key. Seed rows are version 1. */
  version?: number;
}

export interface Asset {
  tag: string;
  zone: 'A' | 'B' | 'C';
  description: string;
}

export interface FieldNote {
  id: string;
  orderId: string;
  date: IsoDate;
  text: string;
}

export interface Clause {
  number: number;
  page: number;
  text: string;
}

export interface DocumentRevision {
  documentId: string;
  title: string;
  revision: number;
  approval: 'approved' | 'draft' | 'withdrawn';
  effective: IsoDate | null;
  pages: number;
  clauses: Clause[];
}

export interface Person {
  id: string;
  name: string;
  role: 'coordinator' | 'supervisor' | 'auditor';
}
