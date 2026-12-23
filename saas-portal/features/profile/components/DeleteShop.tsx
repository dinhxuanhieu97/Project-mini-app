'use client';
import { SHOP_RESTORE_DAYS } from '@saas/schema';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useShop } from '../../../components/layout/Shell';
import { api } from '../../../lib/client';
import { discardAll } from '../../../lib/dirty';
import { SHOP_KEY } from '../../../lib/session-keys';
import { PurgeWarning, ShopConfirm } from './ShopConfirm';

/** Khung "Xóa cửa hàng" cuối trang Thông tin cửa hàng, chỉ Chủ thấy (S170, S176). */
export function DeleteShop() {
  const { shop } = useShop();
  const t = useTranslations('profile');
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
      <h2 id="delete-shop-title">{t('delete.title')}</h2>
      <p className="muted">{t('delete.help')}</p>
      {!open ? (
        <div className="actions">
          <button type="button" className="btn btn--danger" onClick={() => setOpen(true)}>
            {t('delete.open')}
          </button>
        </div>
      ) : (
        <ShopConfirm
          shopName={shop.name}
          submitLabel={t(permanent ? 'delete.submitForever' : 'delete.submit')}
          onSubmit={remove}
          onCancel={() => {
            setOpen(false);
            setPermanent(false);
          }}
        >
          <label className="switch-row">
            <span>
              <b>{t('delete.now')}</b>
              <br />
              <small className="muted">{t('delete.nowHint')}</small>
            </span>
            <input type="checkbox" checked={permanent} onChange={(e) => setPermanent(e.target.checked)} />
          </label>
          {permanent ? (
            <PurgeWarning name={shop.name} />
          ) : (
            <div className="alert alert--warn">
              {t.rich('delete.after', { name: shop.name, b: (c) => <b>{c}</b> })}
              <ul>
                <li>{t('delete.closed')}</li>
                <li>{t('delete.gone')}</li>
                <li>{t('delete.restore', { days: SHOP_RESTORE_DAYS })}</li>
              </ul>
            </div>
          )}
        </ShopConfirm>
      )}
    </section>
  );
}
