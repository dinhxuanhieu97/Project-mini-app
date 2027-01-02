'use client';
import { GATEWAY_LABELS, type BankTransaction } from '@saas/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { FilterTabs } from '../../../components/ui/FilterTabs';
import { Icon } from '../../../components/ui/IconButton';
import { Loading } from '../../../components/ui/Loading';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { api } from '../../../lib/client';
import { useFormat } from '../../../lib/i18n/provider';
import { PAYMENT_SUMMARY_URL } from '../../alerts/components/NewOrders';
import { feedChanged } from '../../alerts/lib/alerts';
import { searchOrders, type OrderSearchResult } from '../lib/orderSearch';
import { PAYMENTS_BASE, txnActions } from '../lib/payments';

const REFRESH_MS = 30_000;

type View = 'check' | 'all';
interface List {
  items: BankTransaction[];
  checkCount: number;
}

/** Tiền về gần đây, và chỗ xử lý khoản hệ thống không chắc là của đơn nào. */
export function Transactions({ merchantId }: { merchantId: string }) {
  // Chưa chọn thì mở mục cần kiểm tra nếu có khoản nào, không thì mở tất cả.
  const [view, setView] = useState<View>();
  const [data, setData] = useState<List>();
  const [error, setError] = useState<unknown>();
  const [picking, setPicking] = useState<string>();
  const [done, setDone] = useState<string>();
  const [busy, setBusy] = useState(false);
  const asked = useRef(0);
  const tr = useTranslations('payments');
  const format = useFormat();

  const load = useCallback(async () => {
    const turn = ++asked.current;
    const get = (v: View) => api<List>(`${PAYMENTS_BASE}/transactions?view=${v}`, { merchantId });
    try {
      let next: View = view ?? 'check';
      let r = await get(next);
      if (!view && !r.items.length) r = await get((next = 'all'));
      // Lượt hỏi cũ về sau thì bỏ, không để ghi đè danh sách mới.
      if (turn !== asked.current) return;
      setView(next);
      setData(r);
      setError(undefined);
    } catch (e) {
      if (turn === asked.current) setError(e);
    }
  }, [merchantId, view]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function run<R>(path: string, message: (r: R) => string, json?: object) {
    setBusy(true);
    setError(undefined);
    setDone(undefined);
    let failed: unknown;
    try {
      const r = await api<R>(`${PAYMENTS_BASE}/${path}`, { method: 'POST', json, merchantId });
      setPicking(undefined);
      setDone(message(r));
    } catch (e) {
      failed = e;
    }
    // Tải lại cả khi lỗi: lỗi thường do người khác vừa xử lý khoản này.
    feedChanged(PAYMENT_SUMMARY_URL);
    await load();
    if (failed) setError(failed);
    setBusy(false);
  }

  const assign = (t: BankTransaction, orderCode: string) =>
    run<{ orderCode: string; amount: number; excess: number }>(
      `transactions/${t.id}/assign`,
      (r) =>
        r.excess > 0
          ? tr('txns.savedExcess', { amount: format.vnd(r.amount), code: r.orderCode, excess: format.vnd(r.excess) })
          : tr('txns.savedAssign', { amount: format.vnd(r.amount), code: r.orderCode }),
      { orderCode },
    );

  return (
    <section className="card stack">
      <div className="head">
        <h2>{tr('txns.title')}</h2>
        <button type="button" className="btn btn--ghost btn--icon" onClick={() => void load()}>
          <Icon icon="reload" />
          {tr('txns.reload')}
        </button>
      </div>
      {data && (
        <FilterTabs
          label={tr('txns.title')}
          tabs={[{ value: 'check', label: tr('txns.check', { n: data.checkCount }) }, { value: 'all', label: tr('txns.all') }]}
          value={view}
          onChange={(v) => { setPicking(undefined); setView(v); }}
        />
      )}
      <StatusNotice onDismiss={() => setDone(undefined)}>{done}</StatusNotice>
      {error !== undefined && !data ? <LoadError error={error} onRetry={() => { setError(undefined); void load(); }} /> : <ErrorBox error={error} />}
      {!data ? (
        !error && <Loading label={tr('txns.loading')} count={3} />
      ) : !data.items.length ? (
        <p className="muted">{tr(view === 'check' ? 'txns.emptyCheck' : 'txns.empty')}</p>
      ) : (
        <ul className="txns">
          {data.items.map((t) => {
            const action = txnActions(t);
            return (
              <li key={t.id}>
                <strong>+{format.vnd(t.amount)}</strong>
                {t.orderCode && <span>{t.orderCode}</span>}
                <span className="muted">{format.dateTime(t.paidAt)}</span>
                {t.backfilled && <small className="badge">{tr('auto.recovered')}</small>}
                {t.review && !t.handled && <span className={`badge badge--pay-${t.needsCheck ? 'unpaid' : 'cod'}`}>{tr(`reason.${t.review}`)}</span>}
                <span className="muted txns__content">
                  {t.source === 'bank'
                    ? `${t.content || tr('txns.noContent')} · ${t.vaNumber ? tr('txns.va', { number: t.vaNumber }) : tr('txns.account', { number: t.accountNumber })}`
                    : tr('txns.gateway', { name: GATEWAY_LABELS[t.source], id: t.content })}
                </span>
                {t.handled && (
                  <div className="actions txns__content">
                    <span>
                      {t.handled.kind === 'ASSIGN'
                        ? tr('txns.assigned', { amount: format.vnd(t.handled.amount ?? 0), code: t.handled.orderCode ?? '', by: t.handled.by, at: format.dateTime(t.handled.at) })
                        : tr('txns.dismissed', { by: t.handled.by, at: format.dateTime(t.handled.at) })}
                    </span>
                    <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => run(`actions/${t.handled!.id}/undo`, () => tr('txns.savedUndo'))}>
                      {tr('txns.undo')}
                    </button>
                  </div>
                )}
                {action && t.review && picking !== t.id && (
                  <>
                    {t.needsCheck && <span className="txns__content">{tr(`advice.${t.review}`, { name: t.source === 'bank' ? 'SePay' : GATEWAY_LABELS[t.source] })}</span>}
                    <div className="actions txns__content">
                      {action === 'assign' && (
                        <button type="button" className={t.needsCheck ? 'btn' : 'btn btn--ghost'} disabled={busy} onClick={() => setPicking(t.id)}>
                          {tr('txns.assign')}
                        </button>
                      )}
                      {/* Tiền không liên quan đơn nào vốn đã không bị nhắc, nên không cần nút này. */}
                      {t.needsCheck && (
                        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => run(`transactions/${t.id}/dismiss`, () => tr('txns.savedDismiss'))}>
                          {tr(action === 'assign' ? 'txns.dismiss' : 'txns.dismissDone')}
                        </button>
                      )}
                    </div>
                  </>
                )}
                {picking === t.id && <OrderPicker merchantId={merchantId} txn={t} busy={busy} onPick={(code) => assign(t, code)} onClose={() => setPicking(undefined)} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function OrderPicker({ merchantId, txn, busy, onPick, onClose }: { merchantId: string; txn: BankTransaction; busy: boolean; onPick: (code: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const tr = useTranslations('payments.txns');
  const format = useFormat();

  return (
    <div className="txns__content stack txn-pick" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <strong>{tr('pick', { amount: format.vnd(txn.amount) })}</strong>
      <label className="field">
        <span>{tr('search')}</span>
        <input type="search" placeholder={tr('searchExample')} autoFocus value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} />
      </label>
      {/* Truy vấn mới có danh sách riêng ngay từ lúc gõ, kể cả khi quay lại từ khóa cũ. */}
      <OrderResults key={JSON.stringify([merchantId, txn.id, q])} merchantId={merchantId} txnId={txn.id} q={q} busy={busy} onPick={onPick} />
      <div className="actions">
        <button type="button" className="btn btn--link" onClick={onClose}>
          {tr('close')}
        </button>
      </div>
    </div>
  );
}

function OrderResults({ merchantId, txnId, q, busy, onPick }: {
  merchantId: string;
  txnId: string;
  q: string;
  busy: boolean;
  onPick: (code: string) => void;
}) {
  const [result, setResult] = useState<OrderSearchResult>();
  const tr = useTranslations('payments.txns');
  const format = useFormat();

  useEffect(() => searchOrders(merchantId, txnId, q, setResult), [merchantId, txnId, q]);

  if (!result) return <Loading label={tr('loadingOrders')} count={2} />;
  if (result.kind === 'error') return <ErrorBox error={result.error} keep />;
  if (!result.items.length) return <p className="muted">{tr(q ? 'noMatch' : 'noOrders')}</p>;

  return (
    <ul className="txn-pick__list">
      {result.items.map((o) => (
        <li key={o.code}>
          <div>
            <strong>{o.code}</strong> · {o.customerName} {o.likely && <span className="badge badge--pay-paid">{tr('likely')}</span>}
            <div className="muted">
              {tr('remaining', { amount: format.vnd(o.remaining) })} · {format.dateTime(o.createdAt)}
            </div>
          </div>
          <button type="button" className="btn btn--ghost" disabled={busy} aria-label={tr('add', { code: o.code })} onClick={() => onPick(o.code)}>
            {tr('addShort')}
          </button>
        </li>
      ))}
    </ul>
  );
}
