'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../../lib/client';
import { isLocalUrl, previewLink, qrModel } from '../lib/qr';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';

interface PreviewToken {
  token: string;
  expiresAt: string;
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

/**
 * Quét QR để xem bản nháp ĐÃ LƯU trên điện thoại thật. Mã sống 30 phút, chỉ xem được bản nháp, không đặt đơn thay khách.
 * Xác nhận ngay trên thẻ (không dùng window.confirm).
 */
export function PhonePreview({ runtimeUrl, unsaved }: { runtimeUrl: string; unsaved: boolean }) {
  const { shop, canEdit } = useShop();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [t, setT] = useState<PreviewToken>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!t) return;
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [t]);

  // Bấm ra ngoài hoặc nhấn Esc thì đóng. Bấm vào bản đang chạy (iframe) không phát sự kiện ở trang này, chỉ làm cửa sổ mất focus.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onBlur = () => document.activeElement instanceof HTMLIFrameElement && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!canEdit) return null;

  async function create() {
    setBusy(true);
    setError(undefined);
    try {
      setT(await api<PreviewToken>(`/api/proxy/manage/apps/${shop.appId}/preview-token`, { method: 'POST', merchantId: shop.id }));
      setNow(Date.now());
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const expired = !!t && new Date(t.expiresAt).getTime() <= now;
  const link = t ? previewLink(runtimeUrl, shop.id, t.token) : '';
  const qr = t && !expired ? qrModel(link) : null;

  return (
    <div className="phone-preview" ref={root}>
      <button
        ref={button}
        type="button"
        className="btn btn--ghost"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open && !t) void create();
        }}
      >
        Xem thử trên điện thoại
      </button>
      {open && (
        <div className="phone-preview__card" role="group" aria-label="Xem thử trên điện thoại">
          <ErrorBox error={error} />
          {busy && !t && <p className="muted">Đang tạo mã…</p>}
          {qr && (
            <svg className="phone-preview__qr" viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} role="img" aria-label="Mã QR xem thử bản nháp" shapeRendering="crispEdges">
              <rect x={-2} y={-2} width={qr.size + 4} height={qr.size + 4} fill="#fff" />
              <path d={qr.path} fill="#000" />
            </svg>
          )}
          {t && !expired && <p>Quét bằng camera điện thoại. Mã hết hạn lúc {hhmm(t.expiresAt)}.</p>}
          {expired && <p role="status">Mã đã hết hạn.</p>}
          {t && (
            <button type="button" className="btn btn--link" onClick={create} disabled={busy}>
              {busy ? 'Đang tạo…' : 'Tạo mã mới'}
            </button>
          )}
          {unsaved && <p className="muted">Bạn đang có thay đổi chưa lưu. Điện thoại chỉ thấy bản đã lưu.</p>}
          {isLocalUrl(runtimeUrl) && (
            <p className="muted">Địa chỉ Mini App đang là {new URL(runtimeUrl).host}, điện thoại không mở được. Dùng địa chỉ máy tính trong cùng Wi‑Fi (ví dụ http://192.168.x.x:5173) hoặc địa chỉ công khai.</p>
          )}
          <p className="muted">Cửa hàng chưa xuất bản thì danh mục, sản phẩm, tin chưa hiện trong bản xem thử. Mở bằng Zalo thật cần kết nối Zalo OA.</p>
        </div>
      )}
    </div>
  );
}
