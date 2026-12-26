import type { Tone } from '../domain/brief';
import type { RecordedRun, RunStep } from '../domain/runs';
import { Bot, ClipboardList, FileText, PenLine, RouteIcon, Search, ShieldCheck, Tag, Truck, type Icon } from './icons';

export const STEP_TYPE: Record<RunStep['kind'], string> = {
  kernel: 'Python plan',
  mcp: 'MCP tool',
  a2a: 'A2A agent',
  model: 'Model call',
  validation: 'Checker',
};

export const RESULT: Record<RunStep['outcome'], string> = { ok: 'OK', failed: 'Failed', refused: 'Refused' };

/** What a step did in plain words, who did it, and the longer version for the exact log. */
export const STEP: Record<string, { icon: Icon; tone: Tone; title: string; by: string; does: string }> = {
  choose_intent: { icon: Bot, tone: 'blue', title: 'Understand the question', by: 'AI model', does: 'Picks the kind of question' },
  plan_reads: {
    icon: RouteIcon,
    tone: 'grey',
    title: 'Plan which records to read',
    by: 'Coordinator agent',
    does: 'Sets which records may be read, and in what order',
  },
  'orders.get': { icon: ClipboardList, tone: 'green', title: 'Read the work order', by: 'Record tool', does: 'Reads the work order and its field notes' },
  'assets.list_for_zone': { icon: Tag, tone: 'green', title: 'List the tags in the zone', by: 'Record tool', does: 'Lists the equipment tags in the zone' },
  'documents.search': { icon: Search, tone: 'green', title: 'Find the current procedure', by: 'Record tool', does: 'Finds the current approved clauses' },
  'evidence.get': { icon: FileText, tone: 'green', title: 'Open the exact clause', by: 'Record tool', does: 'Reads one source by its key' },
  delivery_variance: {
    icon: Truck,
    tone: 'amber',
    title: 'Ask for the delivery dates',
    by: 'Procurement agent',
    does: 'Asks the procurement agent for the delivery dates and the gap',
  },
  write_answer: { icon: PenLine, tone: 'blue', title: 'Write the answer', by: 'AI model', does: 'Words the answer' },
  check_answer: {
    icon: ShieldCheck,
    tone: 'green',
    title: 'Check it against the records',
    by: 'Checker',
    does: 'Compares each claim with the records it cites',
  },
};

export const MISSING_LABEL: Record<string, string> = {
  purchase_order_number: 'Purchase order number',
  equipment_tag: 'Equipment tag',
  expected_delivery_date: 'Expected delivery date',
};

const DATE = new Intl.DateTimeFormat('en-CA', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });
export const recordedOn = ({ recordedAt }: RecordedRun) => `${DATE.format(Date.parse(recordedAt))} UTC`;
export const promptOf = ({ promptVersion }: RecordedRun) => `Version ${promptVersion.replace(/^v/, '')}`;

/** Seconds for the slow steps and milliseconds for the rest. The exact log has every number. */
export function timeOf(ms: number): string {
  if (ms >= 1000) return `${Math.round(ms / 1000)} s`;
  return ms < 1 ? '<1 ms' : `${ms} ms`;
}
