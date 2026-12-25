import { Link } from 'react-router';
import { formatDate, formatFullDate } from '../../domain/dates';
import { labelFromKey } from '../../domain/evidence';
import { GROUP_LABEL } from '../../ui/labels';
import { Page } from '../../ui/Page';
import type { ReportOut } from '../api-types';
import { useLoad, useWorkspace } from '../live';
import { LoadStatus } from '../Status';
import { allOrders } from './LiveOrders';

const LINES = [
  { key: 'received', label: GROUP_LABEL.received, meaning: 'Deliveries with a receipt dated this week.' },
  { key: 'forecastLate', label: GROUP_LABEL.late, meaning: 'Nothing received, and the expected date is after the required date.' },
  { key: 'noExpectedDate', label: GROUP_LABEL.no_date, meaning: 'No expected date and no receipt.' },
  { key: 'waitingForReview', label: 'Needs document review', meaning: 'Work orders marked for a document review. Follow-ups are on the review page.' },
] as const satisfies { key: keyof ReportOut; label: string; meaning: string }[];

export function LiveReport() {
  const { session } = useWorkspace();
  const load = useLoad('report', async (call, signal) => {
    const [report, orders] = await Promise.all([call('GET /reports/weekly', { signal }), allOrders(call, signal)]);
    return { report, orders };
  });
  const { data } = load;
  return (
    <Page
      title="Weekly report"
      heading={`${session.project.name} weekly report`}
      intro={data ? `${formatDate(data.report.weekStart)} to ${formatFullDate(data.report.weekEnd)}, as of ${formatDate(data.report.asOf)} on the simulated clock. Counted on the live server.` : 'Counted on the live server.'}
    >
      <LoadStatus load={load} />
      {data && (
        <table className="orders report-live" role="table" aria-label="Counts for the week">
          <thead role="rowgroup">
            <tr role="row">{['Group', 'Count', 'Work orders and sources'].map((c) => <th key={c} scope="col" role="columnheader">{c}</th>)}</tr>
          </thead>
          <tbody role="rowgroup">
            {LINES.map(({ key, label, meaning }) => {
              const { count, orderIds, sources } = data.report[key];
              return (
                <tr key={key} role="row">
                  <th scope="row" role="rowheader"><strong>{label}</strong><span className="sub">{meaning}</span></th>
                  <td role="cell" data-label="Count"><span className="number">{count}</span></td>
                  <td role="cell" data-label="Records">
                    {orderIds.length === 0 ? 'None' : (
                      <ul>
                        {orderIds.map((id, i) => {
                          const order = data.orders.find((o) => o.id === id);
                          return (
                            <li key={id}>
                              <Link to={`/live/orders/${id}`}>{id}</Link> {order?.title}. {order?.finding.summary}.
                              <span className="sub">Source: {labelFromKey(sources[i] ?? '')}</span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Page>
  );
}
