'use client';
import { useEffect, useState } from 'react';
import { api, useSession } from '../../lib/client';
import { number, time, vnd } from '../../lib/rules';
import { Button, Field, Label, ErrorBox } from '../../components/ui/Controls';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Heading, StatusBadge } from '../../components/ui/List';
import { codesIn, normalizeCode, type PlatformTopup as Tx, REVIEW_TEXT, RESOLUTION_TEXT } from './platform';
import { MoneyList } from './List';
type Wallet = { topupCode: string; merchantName: string };
function Resolve({ t, reload, close }: { t: Tx; reload: () => void; close: () => void }) {
  const codes = codesIn(t.content);
  const [mode, choose] = useState('assign'),
    [code, set] = useState(codes.length === 1 ? codes[0]! : '');
  const [shop, found] = useState<Wallet>(),
    [error, fail] = useState('');
  const normalized = normalizeCode(code),
    assign = mode === 'assign';
  useEffect(() => {
    found(undefined);
    fail('');
    if (!assign || !normalized) return;
    let active = true;
    const timer = setTimeout(
      () =>
        api<Wallet>('wallets/' + normalized).then(
          (w) => {
            if (active) found(w);
          },
          (e) => {
            if (active) fail(e.message);
          },
        ),
      300,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [normalized, assign]);
  const ready = shop && shop.topupCode === normalized;
  const verb = assign ? 'Cộng' : mode === 'REFUNDED' ? 'Ghi đã hoàn' : 'Bỏ qua';
  return (
    <ConfirmDialog
      level={2}
      kind="note"
      title="Xử lý khoản nạp"
      submit={verb + ' ' + vnd(t.amount) + (assign && ready ? ' cho ' + shop.merchantName : '')}
      disabled={assign && !ready}
      close={close}
      save={async (input) => {
        const url = 'topups/' + t.id + '/';
        if (assign) {
          if (!ready) throw Error('Kiểm tra lại mã nạp.');
          const r = await api<{ merchantName: string; balance: number }>(url + 'assign', { ...input, code: shop.topupCode });
          reload();
          return 'Đã cộng ' + vnd(t.amount) + ' cho ' + r.merchantName + '. Số dư mới ' + number(r.balance) + ' Credit.';
        }
        await api(url + 'close', { ...input, resolution: mode });
        reload();
        return 'Đã xử lý ' + vnd(t.amount) + ' · ' + (mode === 'REFUNDED' ? 'Đã hoàn tiền' : 'Bỏ qua');
      }}
    >
      <div className="rounded-control bg-canvas p-3">
        <strong>{vnd(t.amount)}</strong> · {time(t.transactionAt)}
        <p>{t.content || '(trống)'}</p>
        {t.referenceCode}
      </div>
      <Label title="Cách xử lý">
        <select value={mode} onChange={(e) => choose(e.target.value)}>
          <option value="assign">Cộng vào ví cửa hàng</option>
          <option value="REFUNDED">Đã hoàn tiền cho người chuyển</option>
          <option value="IGNORED">Bỏ qua (không phải tiền nạp)</option>
        </select>
      </Label>
      {assign ? (
        <>
          <Field
            label="Mã nạp của cửa hàng"
            required
            value={code}
            onChange={(e) => set(e.target.value)}
            placeholder="Ví dụ: NAP1A2B3C4D5E"
          />
          {codes.length > 1 && (
            <p>
              Có {codes.length} mã · {codes.join(', ')}. Hỏi cửa hàng để chọn đúng mã.
            </p>
          )}
          {error ? (
            <ErrorBox>{error}</ErrorBox>
          ) : (
            <div role="status">
              {ready ? (
                <strong className="text-success">
                  {shop.merchantName} · +{number(Math.floor(t.amount / 1000))} Credit
                </strong>
              ) : normalized ? (
                'Đang tra ví…'
              ) : (
                'Nhập NAP và 10 ký tự của mã nạp.'
              )}
            </div>
          )}
          <p>
            Khoản nạp sẽ chuyển sang Đã xử lý. Không thể đảo trực tiếp. Nếu gán nhầm, báo kế toán và điều chỉnh riêng ở hai cửa
            hàng.
          </p>
        </>
      ) : (
        <p>
          Khoản nạp sẽ đóng, không cộng vào ví. Thao tác này không chuyển tiền và không thể mở lại ở đây. Nếu ghi nhầm, liên hệ kế
          toán.
        </p>
      )}
    </ConfirmDialog>
  );
}
export function Topups() {
  const { me } = useSession();
  const [selected, select] = useState<{ t: Tx; reload: () => void }>();
  return (
    <>
      <Heading title="Khoản nạp cần xử lý" detail="Tiền đã nhận nhưng chưa tự động khớp với ví cửa hàng." />
      <MoneyList<Tx>
        resource="topups"
        tabs={[
          ['open', 'Cần xử lý'],
          ['done', 'Đã xử lý'],
        ]}
        match={(t) => [t.content, t.referenceCode, t.accountNumber, t.amount, t.merchantName, t.note, t.resolvedBy].join(' ')}
        placeholder="Tìm nội dung, mã…"
        empty="Không có khoản nạp trong mục này."
        cols={(reload) => [
          {
            label: 'Giao dịch',
            cell: (t) => (
              <>
                <strong>{time(t.transactionAt)}</strong>
                <p className="text-muted">{t.referenceCode || 'Không có mã tham chiếu'}</p>
              </>
            ),
          },
          {
            label: 'Nội dung',
            cell: (t) => (
              <>
                {t.content || '(trống)'}
                <p className="text-muted">TK nhận · {t.accountNumber}</p>
              </>
            ),
          },
          { label: 'Số tiền', right: true, cell: (t) => <strong>{vnd(t.amount)}</strong> },
          {
            label: 'Trạng thái',
            cell: (t) => (
              <StatusBadge tone={t.resolution ? 'success' : 'warning'}>
                {t.resolution ? RESOLUTION_TEXT[t.resolution] : REVIEW_TEXT[t.review]}
              </StatusBadge>
            ),
          },
          {
            label: 'Xử lý',
            cell: (t) =>
              t.resolution ? (
                <>
                  {t.merchantName && <strong>{t.merchantName}</strong>}
                  <p>{t.note}</p>
                  <p className="text-muted">
                    {t.resolvedBy} · {time(t.resolvedAt!)}
                  </p>
                </>
              ) : (
                me.permissions.includes('money.settle') && (
                  <Button tone="soft" onClick={() => select({ t, reload })}>
                    Xử lý
                  </Button>
                )
              ),
          },
        ]}
      />
      {selected && <Resolve {...selected} close={() => select(undefined)} />}
    </>
  );
}
