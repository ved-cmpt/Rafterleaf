import { formatDate } from '../domain/dates';
import { resolveSource, type SourceKey } from '../domain/evidence';
import { FileText, SheetIcon, StickyNote, type Icon } from './icons';

/** How a source is named on its button, its tab and its panel. */
export interface SourceHead {
  icon: Icon;
  /** Short name on a button or tab, such as "RC-07 rev 3". */
  tab: string;
  name: string;
  where: string;
  /** Starts with the short name, so what is read out matches what is seen. */
  label: string;
}

const SHEET_ITEM: Record<string, string> = { Orders: 'Work order', Deliveries: 'Purchase order', Assets: 'Equipment tag' };

/** Everything the key itself says. Used where the record is on the server. */
export function headFromKey(key: SourceKey): SourceHead {
  const row = /^(.+)@v\d+:(\w+):(\d+)$/.exec(key);
  if (row) {
    const [, id = '', sheet = '', n = ''] = row;
    return { icon: SheetIcon, tab: id, name: `${SHEET_ITEM[sheet] ?? sheet} ${id}`, where: `${sheet} sheet, row ${n}`, label: `${id}, ${sheet} row ${n}` };
  }
  const clause = /^(.+)@(\d+):p(\d+):c(\d+)$/.exec(key);
  if (clause) {
    const [, doc = '', revision = '', page = '', n = ''] = clause;
    const place = `page ${page}, clause ${n}`;
    return { icon: FileText, tab: `${doc} rev ${revision}`, name: `${doc} revision ${revision}`, where: `P${place.slice(1)}`, label: `${doc} rev ${revision}, ${place}` };
  }
  const id = key.replace(/@v\d+$/, '');
  return { icon: StickyNote, tab: id, name: `Field note ${id}`, where: 'Written on site', label: `${id}, field note` };
}

/** The same, with what the built-in record adds. */
export function headFromRecord(key: SourceKey): SourceHead {
  const head = headFromKey(key);
  const source = resolveSource(key);
  switch (source.kind) {
    case 'clause':
      return { ...head, name: source.document.title, where: `${head.name}, ${head.where.toLowerCase()}` };
    case 'note':
      return { ...head, where: `${formatDate(source.note.date)}, about ${source.note.orderId}` };
    case 'delivery':
      return source.delivery.version
        ? { ...head, tab: `${head.tab} changed`, where: `${head.where}, after the change`, label: `${head.tab} changed, Deliveries row ${source.row}` }
        : head;
    default:
      return head;
  }
}
