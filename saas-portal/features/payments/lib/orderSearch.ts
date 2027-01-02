import type { AssignableOrder } from '@saas/schema';
import { api } from '../../../lib/client';
import { PAYMENTS_BASE } from './payments';

export type OrderSearchResult =
  | { kind: 'ready'; items: AssignableOrder[] }
  | { kind: 'error'; error: unknown };

export function searchOrders(merchantId: string, txnId: string, q: string, show: (result: OrderSearchResult) => void) {
  let stale = false;
  const timer = setTimeout(async () => {
    try {
      const { items } = await api<{ items: AssignableOrder[] }>(
        `${PAYMENTS_BASE}/transactions/${txnId}/orders?${new URLSearchParams({ q })}`,
        { merchantId },
      );
      if (!stale) show({ kind: 'ready', items });
    } catch (error) {
      if (!stale) show({ kind: 'error', error });
    }
  }, q ? 300 : 0);

  return () => {
    stale = true;
    clearTimeout(timer);
  };
}
