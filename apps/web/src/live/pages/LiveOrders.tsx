import { useEffect, useState } from 'react';
import type { OrderStatus } from '../../data/types';
import { ORDER_STATUS } from '../../ui/labels';
import { OrderSearch, OrdersTable } from '../../ui/OrdersTable';
import { Page } from '../../ui/Page';
import { useLoad } from '../live';
import { allOrders } from '../records';
import { LoadStatus } from '../Status';

const TYPING_PAUSE_MS = 300;

/** The search and the status are answered by the API. The tabs sort what it returned. */
export function LiveOrders() {
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<OrderStatus | ''>('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const load = useLoad(
    'orders',
    async (call, signal) => {
      const [orders, followUps] = await Promise.all([allOrders(call, signal, { q, status }), call('GET /follow-ups', { signal })]);
      return orders.map(({ finding, ...order }) => {
        const followUp = followUps.items.find((f) => f.orderId === order.id);
        return {
          ...order,
          kind: finding.kind,
          gap: finding.actualVariance ?? finding.forecastVariance,
          confirmedTag: order.equipmentTag ? null : (followUp?.equipmentTag ?? null),
          followUp: followUp?.state ?? null,
        };
      });
    },
    `${status} ${q}`,
  );

  return (
    <Page title="Work orders">
      <LoadStatus load={load} />
      <OrdersTable
        rows={load.data}
        base="/live"
        busy={load.loading}
        onClear={() => {
          setTyped('');
          setQ('');
          setStatus('');
        }}
        tools={
          <>
            <OrderSearch value={typed} onChange={setTyped} />
            <label>
              <span className="sr-only">Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as OrderStatus | '')}>
                <option value="">Any status</option>
                {Object.entries(ORDER_STATUS).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </>
        }
      />
    </Page>
  );
}
