'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../lib/client';
import { KIND_LABEL, TOPUP_PRESETS, creditsFor, formatCredit, formatDelta, parseAmount, type WalletView } from '../lib/wallet';
import { BillingSection } from './BillingSection';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { viFormat } from '../../../lib/i18n/format';

/** Ví Credit: số dư, nạp bằng chuyển khoản (tự đối soát), lịch sử biến động. Chỉ OWNER/ADMIN. */
export function Wallet() {
  const { shop, isManager } = useShop();
  const [data, setData] = useState<WalletView>();
  const [error, setError] = useState<unknown>();
  const [input, setInput] = useState('500.000');
  const [checking, setChecking] = useState(false);
  const amount = parseAmount(input);
  const validAmount = amount !== null && !Number.isNaN(amount) ? amount : undefined;

  const load = useCallback(
    (n?: number) => api<WalletView>(`/api/proxy/manage/wallet${n ? `?amount=${n}` : ''}`, { merchantId: shop.id }),
    [shop.id],
  );

  useEffect(() => {
    if (!isManager) return;
    const t = setTimeout(() => load(validAmount).then(setData).catch(setError), 300);
    return () => clearTimeout(t);
  }, [load, validAmount, isManager]);

  async function recheck() {
    setChecking(true);
    try {
      setData(await load(validAmount));
      setError(undefined);
    } catch (e) {
      setError(e);
    } finally {
      setChecking(false);
    }
  }

  if (!isManager) return <div className="alert">Chỉ chủ cửa hàng hoặc quản trị viên xem được ví Credit.</div>;
  if (!data) return error ? <LoadError error={error} /> : <p role="status">Đang tải…</p>;

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>Ví Credit</h1>
        <span className="muted">1 Credit = 1.000đ, đã gồm VAT</span>
      </div>
      {error ? <ErrorBox error={error} /> : null}
      <div className="page-cols">
        <div className="stack">
          <section className="card wallet-balance">
            <span className="muted">Số dư</span>
            <strong className="wallet-balance__value">{formatCredit(data.balance)}</strong>
            <a href="/addons">Dùng để mua tiện ích</a>
          </section>

          <section className="card">
            <h2>Nạp Credit</h2>
            {!data.emailVerified ? (
              <p className="muted">Xác minh email để nạp Credit: mở thư xác minh hoặc bấm "Gửi lại thư xác minh" ở đầu trang.</p>
            ) : !data.topup ? (
              <p className="muted">Nền tảng chưa mở nạp tiền. Vui lòng quay lại sau.</p>
            ) : (
              <div className="topup">
                <div className="stack">
                  <label className="field">
                    <span>Số tiền muốn nạp</span>
                    <input inputMode="numeric" value={input} onChange={(e) => setInput(e.target.value)} aria-invalid={amount !== null && Number.isNaN(amount)} />
                  </label>
                  {amount !== null && Number.isNaN(amount) ? (
                    <small className="field-error">Nhập số tiền chẵn nghìn đồng, ví dụ 500.000.</small>
                  ) : (
                    validAmount && <small className="muted">Nhận {formatCredit(creditsFor(validAmount))}</small>
                  )}
                  <div className="topup__presets">
                    {TOPUP_PRESETS.map((p) => (
                      <button key={p} type="button" className="btn btn--ghost" aria-pressed={validAmount === p} onClick={() => setInput(p.toLocaleString('vi-VN'))}>
                        {p.toLocaleString('vi-VN')}
                      </button>
                    ))}
                  </div>
                  <dl className="topup__info">
                    <dt>Ngân hàng</dt>
                    <dd>{data.topup.bankCode}</dd>
                    <dt>Số tài khoản</dt>
                    <dd>
                      <strong>{data.topup.accountNumber}</strong>
                    </dd>
                    <dt>Chủ tài khoản</dt>
                    <dd>{data.topup.accountName}</dd>
                    <dt>Nội dung</dt>
                    <dd>
                      <strong className="topup__code">{data.topup.content}</strong>{' '}
                      <button type="button" className="btn btn--ghost" onClick={() => navigator.clipboard?.writeText(data.topup!.content)}>
                        Chép
                      </button>
                    </dd>
                  </dl>
                  <p className="muted">
                    Ghi đúng nội dung để hệ thống tự cộng Credit. Mỗi cửa hàng có một mã riêng, dùng được cho mọi lần nạp. Tiền về thì số dư tự cập nhật, thường trong vài phút.
                  </p>
                  <p className="muted">
                    Mỗi lần nạp có một hóa đơn điện tử, gửi tới email ở mục Hóa đơn bên dưới. Credit chỉ dùng trong Mini App Portal, không đổi lại thành tiền và không hoàn lại.
                  </p>
                  <div>
                    <button type="button" className="btn" onClick={recheck} disabled={checking}>
                      {checking ? 'Đang kiểm tra…' : 'Tôi đã chuyển, kiểm tra số dư'}
                    </button>
                  </div>
                </div>
                {validAmount && <img className="topup__qr" src={data.topup.qrUrl} alt={`Mã QR chuyển ${validAmount.toLocaleString('vi-VN')}đ, nội dung ${data.topup.content}`} width={220} height={220} />}
              </div>
            )}
          </section>
        </div>
        <BillingSection />
        <section className="card table-scroll">
          <h2>Lịch sử</h2>
          {data.ledger.length === 0 ? (
            <p className="muted">Chưa có giao dịch nào.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Loại</th>
                  <th>Nội dung</th>
                  <th className="num">Biến động</th>
                  <th className="num">Số dư</th>
                </tr>
              </thead>
              <tbody>
                {data.ledger.map((l) => (
                  <tr key={l.id}>
                    <td>{viFormat.dateTime(l.createdAt)}</td>
                    <td>{KIND_LABEL[l.kind]}</td>
                    <td>{l.note}</td>
                    <td className={`num ${l.delta > 0 ? 'wallet-in' : ''}`}>{formatDelta(l.delta)}</td>
                    <td className="num">{l.balanceAfter.toLocaleString('vi-VN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
