'use client';
import { PAYMENT_REVIEW_LABELS, type BankTransaction, type PaymentAccount } from '@saas/schema';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../../../lib/client';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';

const BASE = '/api/proxy/manage/payments';
const REFRESH_MS = 30_000;
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

interface AccountData {
  account: PaymentAccount | null;
  webhookUrl: string;
  webhookKey?: string;
}

export function Payments() {
  const { shop } = useShop();
  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>Thanh toán</h1>
      </div>
      <div className="page-cols">
        {shop.role !== 'STAFF' && <Account merchantId={shop.id} isOwner={shop.role === 'OWNER'} />}
        <Transactions merchantId={shop.id} />
      </div>
    </div>
  );
}

function Account({ merchantId, isOwner }: { merchantId: string; isOwner: boolean }) {
  const [data, setData] = useState<AccountData>();
  const [key, setKey] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState<string>();
  const [busy, setBusy] = useState(false);
  const unsaved = useFormUnsaved();

  const load = useCallback(() => {
    api<AccountData>(`${BASE}/account`, { merchantId }).then(setData, setError);
  }, [merchantId]);
  useEffect(load, [load]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = new FormData(form);
    const value = (name: string) => String(fields.get(name) ?? '');
    const rotate = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'rotate';
    setBusy(true);
    setError(undefined);
    setSaved(undefined);
    try {
      if (rotate) {
        const r = await api<{ webhookKey: string }>(`${BASE}/account/webhook-key`, { method: 'POST', json: { password: value('password') }, merchantId });
        setKey(r.webhookKey);
      } else {
        const r = await api<AccountData>(`${BASE}/account`, {
          method: 'PUT',
          json: { bankCode: value('bankCode'), accountNumber: value('accountNumber'), accountName: value('accountName'), password: value('password') },
          merchantId,
        });
        const old = data?.account?.accountNumber;
        setData(r);
        if (r.webhookKey) setKey(r.webhookKey);
        setSaved(
          old && old !== r.account?.accountNumber
            ? `Đã lưu tài khoản nhận tiền. Khách đặt đơn trước đó có thể vẫn chuyển vào tài khoản cũ ${old}. Hãy giữ tài khoản cũ trên SePay đến khi các đơn đó xong.`
            : 'Đã lưu tài khoản nhận tiền.',
        );
        unsaved.clear();
      }
    } catch (err) {
      setError(err);
    } finally {
      // Không giữ mật khẩu trên màn hình.
      (form.elements.namedItem('password') as HTMLInputElement).value = '';
      setBusy(false);
    }
  }

  if (!data) return error ? <LoadError error={error} /> : <p>Đang tải tài khoản nhận tiền…</p>;
  const a = data.account;
  const input = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="field">
      <span>{label}</span>
      {props.type === 'password' ? <PasswordInput name={name} required disabled={!isOwner || busy} {...props} /> : <input name={name} required disabled={!isOwner || busy} {...props} />}
    </label>
  );
  return (
    <>
      <section className="card stack">
        <h2>Tài khoản nhận tiền</h2>
        <p className="muted">
          Khách chuyển khoản thẳng vào tài khoản này, nền tảng không giữ tiền.
          {!a && ' Khi chưa cài, Mini App chỉ có trả tiền khi nhận hàng.'}
          {!isOwner && ' Chỉ chủ cửa hàng được thay đổi.'}
        </p>
        <form key={a?.updatedAt ?? 'new'} className="stack" onSubmit={submit} aria-busy={busy} onChange={(e) => { setSaved(undefined); unsaved.onChange(e); }}>
          {input('bankCode', 'Mã ngân hàng', { defaultValue: a?.bankCode, placeholder: 'Ví dụ MBBank, Vietcombank, ACB', maxLength: 20 })}
          {input('accountNumber', 'Số tài khoản', { defaultValue: a?.accountNumber, maxLength: 30, autoComplete: 'off' })}
          {input('accountName', 'Tên chủ tài khoản', { defaultValue: a?.accountName, maxLength: 120 })}
          {isOwner && input('password', 'Mật khẩu đăng nhập (xác nhận thay đổi)', { type: 'password', autoComplete: 'current-password', maxLength: 128 })}
          <ErrorBox error={error} />
          {isOwner && (
            <div className="actions">
              <button type="submit" className="btn" disabled={busy}>
                {busy ? 'Đang xử lý…' : 'Lưu tài khoản'}
              </button>
              {a && (
                <button type="submit" value="rotate" className="btn btn--ghost" disabled={busy} formNoValidate>
                  Tạo khóa webhook mới
                </button>
              )}
            </div>
          )}
        </form>
        <StatusNotice onDismiss={() => setSaved(undefined)}>{saved}</StatusNotice>
      </section>
      {a && (
        <section className="card stack">
          <h2>Kết nối SePay để đơn tự chuyển “Đã thanh toán”</h2>
          <ol className="steps">
            <li>Trên SePay, liên kết đúng tài khoản ngân hàng ở trên.</li>
            <li>
              Thêm webhook cho giao dịch tiền vào, địa chỉ:
              <code className="secret">{data.webhookUrl}</code>
            </li>
            <li>Chọn xác thực “API Key” và dán khóa webhook của cửa hàng.</li>
            <li>Nếu bật nhận diện mã thanh toán: tiền tố DH, phần sau 6 ký tự gồm số và chữ.</li>
          </ol>
          {key ? (
            <div className="alert">
              Khóa webhook (chỉ hiện một lần, chép ngay):
              <code className="secret">{key}</code>
            </div>
          ) : (
            <p className="muted">Khóa webhook chỉ hiện lúc tạo. Mất khóa thì tạo khóa mới rồi cập nhật trên SePay.</p>
          )}
        </section>
      )}
    </>
  );
}

function Transactions({ merchantId }: { merchantId: string }) {
  const [items, setItems] = useState<BankTransaction[]>();
  const [error, setError] = useState<unknown>();

  const load = useCallback(() => {
    api<{ items: BankTransaction[] }>(`${BASE}/transactions`, { merchantId }).then((r) => {
      setItems(r.items);
      setError(undefined);
    }, setError);
  }, [merchantId]);
  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  return (
    <section className="card stack">
      <div className="head">
        <h2>Tiền về gần đây</h2>
        <button type="button" className="btn btn--ghost" onClick={load}>
          Tải lại
        </button>
      </div>
      <ErrorBox error={error} />
      {!items ? (
        !error && <p>Đang tải giao dịch…</p>
      ) : !items.length ? (
        <p className="muted">Chưa có giao dịch nào SePay báo về.</p>
      ) : (
        <ul className="txns">
          {items.map((t) => (
            <li key={t.id}>
              <strong>+{vnd(t.amount)}</strong>
              <span>{t.orderCode ?? '—'}</span>
              <span className="muted">{new Date(t.paidAt).toLocaleString('vi-VN')}</span>
              <span className="muted txns__content">
                {t.content || 'Không có nội dung'} · TK {t.accountNumber}
              </span>
              {t.review && <span className="badge badge--pay-unpaid">Cần kiểm tra: {PAYMENT_REVIEW_LABELS[t.review]}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
