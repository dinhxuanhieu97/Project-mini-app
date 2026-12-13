'use client';
import { SHOP_RESTORE_DAYS } from '@saas/schema';
import { useState } from 'react';
import { useShop } from '../../../components/layout/Shell';
import { api } from '../../../lib/client';
import { discardAll } from '../../../lib/dirty';
import { SHOP_KEY } from '../../../lib/session-keys';
import { PurgeWarning, ShopConfirm } from './ShopConfirm';

/** Khung "Xóa cửa hàng" cuối trang Thông tin cửa hàng, chỉ Chủ thấy (S170, S176). */
export function DeleteShop() {
  const { shop } = useShop();
  const [open, setOpen] = useState(false);
  const [permanent, setPermanent] = useState(false);

  if (shop.role !== 'OWNER') return null;

  async function remove(confirm: { name: string; password: string }) {
    await api(`/api/proxy/manage/shops/${shop.id}`, { method: 'DELETE', merchantId: shop.id, json: { ...confirm, permanent } });
    // Cửa hàng không còn: bỏ phần đang gõ dở để trình duyệt không hỏi lại khi chuyển trang.
    discardAll();
    localStorage.removeItem(SHOP_KEY);
    window.location.assign(permanent ? '/account?da-xoa-han=1' : `/account?da-xoa=${shop.id}`);
  }

  return (
    <section className="card stack" aria-labelledby="delete-shop-title">
      <h2 id="delete-shop-title">Xóa cửa hàng</h2>
      <p className="muted">Dùng khi bạn không còn bán ở cửa hàng này.</p>
      {!open ? (
        <div className="actions">
          <button type="button" className="btn btn--danger" onClick={() => setOpen(true)}>
            Xóa cửa hàng này
          </button>
        </div>
      ) : (
        <ShopConfirm
          shopName={shop.name}
          submitLabel={permanent ? 'Xóa vĩnh viễn' : 'Xóa cửa hàng'}
          onSubmit={remove}
          onCancel={() => {
            setOpen(false);
            setPermanent(false);
          }}
        >
          <label className="switch-row">
            <span>
              <b>Xóa hẳn ngay</b>
              <br />
              <small className="muted">Không giữ lại để khôi phục.</small>
            </span>
            <input type="checkbox" checked={permanent} onChange={(e) => setPermanent(e.target.checked)} />
          </label>
          {permanent ? (
            <PurgeWarning name={shop.name} />
          ) : (
            <div className="alert alert--warn">
              Sau khi xóa <b>{shop.name}</b>:
              <ul>
                <li>Khách không mở được Mini App, không đặt hàng hay đặt lịch được nữa.</li>
                <li>Cửa hàng biến khỏi danh sách của bạn và của mọi nhân viên.</li>
                <li>
                  Bạn khôi phục được trong {SHOP_RESTORE_DAYS} ngày ở trang Cài đặt. Sau {SHOP_RESTORE_DAYS} ngày hệ thống tự xóa hẳn, không lấy lại được.
                </li>
              </ul>
            </div>
          )}
        </ShopConfirm>
      )}
    </section>
  );
}
