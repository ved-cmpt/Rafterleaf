import type { Asset, Delivery, DocumentRevision, FieldNote, Person, WorkOrder } from './types';

/*
 * Fictional records for the Cedar Yard project. This file holds source facts only.
 * Variances, counts and findings are calculated in ../domain.
 * Order matters: a record's position gives its row number in the source sheet.
 */

export const PROJECT = { id: 'CY', name: 'Cedar Yard' } as const;
export const TIME_ZONE = 'America/Edmonton';

/** The demo clock is fixed at 2027-05-18, 09:00 in Edmonton. */
export const CLOCK_START = '2027-05-18T15:00:00.000Z';
export const TODAY = '2027-05-18';

export const PEOPLE = {
  coordinator: { id: 'cy-alex', name: 'Alex', role: 'coordinator' },
  supervisor: { id: 'cy-jo', name: 'Jo', role: 'supervisor' },
} as const satisfies Record<Person['role'], Person>;

export const ORDERS: readonly WorkOrder[] = [
  { id: 'WO-1039', title: 'Replace conveyor guard rail', zone: 'A', status: 'complete', poNumber: 'PO-312', equipmentTag: 'C-110', documentId: null, planned: '2027-05-12' },
  { id: 'WO-1040', title: 'Repaint pipe rack supports', zone: 'C', status: 'in_progress', poNumber: 'PO-313', equipmentTag: 'R-301', documentId: null, planned: '2027-05-17' },
  { id: 'WO-1041', title: 'Replace flow transmitter', zone: 'A', status: 'scheduled', poNumber: 'PO-314', equipmentTag: 'F-118', documentId: null, planned: '2027-05-20' },
  { id: 'WO-1042', title: 'Replace pump seal', zone: 'B', status: 'waiting_materials', poNumber: 'PO-318', equipmentTag: null, documentId: null, planned: '2027-05-19' },
  { id: 'WO-1043', title: 'Fit pump gasket set', zone: 'B', status: 'scheduled', poNumber: 'PO-315', equipmentTag: 'P-205', documentId: null, planned: '2027-05-20' },
  { id: 'WO-1044', title: 'Install valve actuator', zone: 'C', status: 'waiting_materials', poNumber: 'PO-319', equipmentTag: 'V-307', documentId: null, planned: '2027-05-21' },
  { id: 'WO-1045', title: 'Replace panel nameplates', zone: 'A', status: 'needs_review', poNumber: null, equipmentTag: 'N-120', documentId: 'IC-12', planned: '2027-05-22' },
  { id: 'WO-1046', title: 'Swap filter housing', zone: 'C', status: 'scheduled', poNumber: 'PO-317', equipmentTag: 'H-310', documentId: null, planned: '2027-05-21' },
  { id: 'WO-1047', title: 'Replace cable tray covers', zone: 'C', status: 'in_progress', poNumber: 'PO-316', equipmentTag: 'T-312', documentId: null, planned: '2027-05-18' },
];

export const DELIVERIES: readonly Delivery[] = [
  { poNumber: 'PO-312', item: 'Guard rail set', shortName: 'guard rail set', required: '2027-05-10', expected: '2027-05-10', received: '2027-05-10' },
  { poNumber: 'PO-313', item: 'Touch-up paint', shortName: 'paint', required: '2027-05-14', expected: '2027-05-14', received: '2027-05-13' },
  { poNumber: 'PO-314', item: 'Flow transmitter', shortName: 'transmitter', required: '2027-05-14', expected: '2027-05-14', received: '2027-05-14' },
  { poNumber: 'PO-315', item: 'Pump gasket set', shortName: 'gasket set', required: '2027-05-17', expected: '2027-05-17', received: '2027-05-17' },
  { poNumber: 'PO-316', item: 'Cable tray covers', shortName: 'tray covers', required: '2027-05-12', expected: '2027-05-12', received: '2027-05-14' },
  { poNumber: 'PO-317', item: 'Filter housing', shortName: 'filter housing', required: '2027-05-20', expected: '2027-05-20', received: null },
  { poNumber: 'PO-318', item: 'Pump seal kit', shortName: 'seal kit', required: '2027-05-17', expected: '2027-05-21', received: null },
  { poNumber: 'PO-319', item: 'Valve actuator', shortName: 'valve actuator', required: '2027-05-19', expected: null, received: null },
];

export const ASSETS: readonly Asset[] = [
  { tag: 'C-110', zone: 'A', description: 'Conveyor' },
  { tag: 'F-118', zone: 'A', description: 'Flow transmitter' },
  { tag: 'N-120', zone: 'A', description: 'Control panel' },
  { tag: 'P-204', zone: 'B', description: 'Transfer pump, north bay' },
  { tag: 'P-205', zone: 'B', description: 'Transfer pump, south bay' },
  { tag: 'H-310', zone: 'C', description: 'Filter housing' },
  { tag: 'R-301', zone: 'C', description: 'Pipe rack' },
  { tag: 'T-312', zone: 'C', description: 'Cable tray' },
  { tag: 'V-307', zone: 'C', description: 'Control valve' },
];

export const NOTES: readonly FieldNote[] = [
  {
    id: 'FN-41',
    orderId: 'WO-1042',
    date: '2027-05-17',
    text: 'Zone B pump seal kit still pending. Confirm the delivery date with receiving.',
  },
];

export const DOCUMENTS: readonly DocumentRevision[] = [
  {
    documentId: 'RC-07',
    title: 'Receiving procedure',
    revision: 2,
    approval: 'approved',
    effective: '2026-09-01',
    pages: 3,
    clauses: [
      { number: 3, page: 2, text: 'Receiving records the date each delivery arrives.' },
      { number: 4, page: 2, text: 'A delivery follow-up must include the purchase order number.' },
      { number: 5, page: 2, text: 'Receiving replies to the project coordinator.' },
    ],
  },
  {
    documentId: 'RC-07',
    title: 'Receiving procedure',
    revision: 3,
    approval: 'approved',
    effective: '2027-05-01',
    pages: 3,
    clauses: [
      { number: 3, page: 2, text: 'Receiving records the date each delivery arrives.' },
      { number: 4, page: 2, text: 'A delivery follow-up must include the purchase order number and equipment tag.' },
      { number: 5, page: 2, text: 'Receiving replies to the project coordinator.' },
    ],
  },
  {
    documentId: 'IC-12',
    title: 'Nameplate inspection record',
    revision: 1,
    approval: 'draft',
    effective: null,
    pages: 1,
    clauses: [{ number: 1, page: 1, text: 'List each nameplate replaced and the panel it belongs to.' }],
  },
];
