import type { RecordedRun, RunStep } from '../domain/runs';

export const STEP_TYPE: Record<RunStep['kind'], string> = {
  kernel: 'Python plan',
  mcp: 'MCP tool',
  a2a: 'A2A agent',
  model: 'Model call',
  validation: 'Checker',
};

export const STEP_DOES: Record<string, string> = {
  choose_intent: 'Picks the kind of question',
  plan_reads: 'Sets which records may be read, and in what order',
  'orders.get': 'Reads the work order and its field notes',
  'assets.list_for_zone': 'Lists the equipment tags in the zone',
  'documents.search': 'Finds the current approved clauses',
  'evidence.get': 'Reads one source by its key',
  delivery_variance: 'Asks the procurement agent for the delivery dates and the gap',
  write_answer: 'Words the answer',
  check_answer: 'Compares each claim with the records it cites',
};

export const MISSING_LABEL: Record<string, string> = {
  purchase_order_number: 'Purchase order number',
  equipment_tag: 'Equipment tag',
  expected_delivery_date: 'Expected delivery date',
};

const DATE = new Intl.DateTimeFormat('en-CA', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });
export const recordedOn = ({ recordedAt }: RecordedRun) => `${DATE.format(Date.parse(recordedAt))} UTC`;
export const secondsOf = (ms: number) => `${Math.round(ms / 1000)} seconds`;
