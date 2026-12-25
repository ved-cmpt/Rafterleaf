import seed from '../../../../data/seed.json';
import type { Asset, Delivery, DocumentRevision, FieldNote, Person, WorkOrder } from './types';

/*
 * Fictional records for the Cedar Yard project, read from data/seed.json at the repository root.
 * That file holds source facts only. Variances, counts and findings are calculated in ../domain.
 * Order matters: a record's position gives its row number in the source sheet.
 */

export const PROJECT = seed.project;
export const TIME_ZONE = seed.timeZone;

/** The demo clock is fixed at 2027-05-18, 09:00 in Edmonton. */
export const CLOCK_START = seed.clockStart;
export const TODAY = seed.today;

function personWith<R extends Person['role']>(role: R): Person & { role: R } {
  const person = seed.people.find((p) => p.role === role);
  if (!person) throw new Error(`No ${role} in the seed records`);
  return { id: person.id, name: person.name, role };
}

/** The two people a visitor can act as. */
export const PEOPLE = { coordinator: personWith('coordinator'), supervisor: personWith('supervisor') };

export const ORDERS = seed.orders as readonly WorkOrder[];
export const DELIVERIES: readonly Delivery[] = seed.deliveries;
export const ASSETS = seed.assets as readonly Asset[];
export const NOTES: readonly FieldNote[] = seed.notes;
export const DOCUMENTS = seed.documents as readonly DocumentRevision[];
