'use client';
import { sameShopName } from '@saas/schema';
import { useState, type FormEvent, type ReactNode } from 'react';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { ErrorBox } from '../../../components/ui/ui';

/** Cảnh báo dùng chung cho mọi lối xóa hẳn (S176). */
export function PurgeWarning({ name }: { name: string }) {
  return (
    <div className="alert alert--error" role="alert">
      <b>Xóa hẳn {name} thì không khôi phục được.</b>
      <ul>
        <li>Mất vĩnh viễn giao diện, sản phẩm, dịch vụ, ảnh, đơn hàng, lịch hẹn, thông tin khách và tài khoản nhận tiền.</li>
        <li>Nhân viên mất quyền vào cửa hàng này.</li>
        <li>Còn Credit trong ví thì liên hệ hỗ trợ trước khi xóa.</li>
        <li>Hóa đơn và lịch sử nạp Credit được nền tảng giữ lại theo quy định kế toán. Bản sao lưu cũ tự hết hạn sau 14 ngày.</li>
      </ul>
    </div>
  );
}

/** Gõ lại tên cửa hàng và mật khẩu rồi mới bấm được. */
export function ShopConfirm({
  shopName,
  submitLabel,
  children,
  onSubmit,
  onCancel,
}: {
  shopName: string;
  submitLabel: string;
  children: ReactNode;
  /** Thành công thì nơi gọi chuyển trang; lỗi thì ném ra để hiện ở đây. */
  onSubmit: (confirm: { name: string; password: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const matched = sameShopName(name, shopName);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await onSubmit({ name, password });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      {children}
      <ErrorBox error={error} />
      <label className="field">
        <span>Gõ lại tên cửa hàng</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" required autoFocus />
        <small className="muted">{matched ? 'Đúng tên.' : `Gõ: ${shopName}`}</small>
      </label>
      <label className="field">
        <span>Mật khẩu đăng nhập của bạn</span>
        <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
      </label>
      <div className="actions">
        <button className="btn btn--danger" disabled={busy || !matched || !password}>
          {busy ? 'Đang xóa…' : submitLabel}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Giữ lại
        </button>
      </div>
    </form>
  );
}
