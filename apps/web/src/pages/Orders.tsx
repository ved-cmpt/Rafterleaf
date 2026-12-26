import { useState } from 'react';
import { factsOf, gapOf } from '../domain/brief';
import { allFindings } from '../domain/findings';
import { currentDeliveries } from '../domain/records';
import { useDemo } from '../ui/demo';
import { OrderSearch, OrdersTable, type OrderRow } from '../ui/OrdersTable';
import { Page } from '../ui/Page';

export function Orders() {
  const { state } = useDemo();
  const [query, setQuery] = useState('');
  const text = query.trim().toLowerCase();
  const rows = allFindings(currentDeliveries(state.dateChanged))
    .filter(({ order }) => [order.id, order.title, order.poNumber, order.equipmentTag].some((v) => v?.toLowerCase().includes(text)))
    .map((finding): OrderRow => {
      const { order, kind } = finding;
      const followUp = state.followUps[order.id];
      return {
        ...order,
        kind,
        gap: gapOf(factsOf(finding)),
        confirmedTag: order.equipmentTag ? null : (followUp?.equipmentTag ?? null),
        followUp: followUp?.state ?? null,
      };
    });
  return (
    <Page title="Work orders">
      <OrdersTable rows={rows} base="" tools={<OrderSearch value={query} onChange={setQuery} />} onClear={() => setQuery('')} />
    </Page>
  );
}
