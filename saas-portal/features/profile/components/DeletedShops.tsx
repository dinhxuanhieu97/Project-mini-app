'use client';
import type { DeletedShop } from '@saas/schema';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';
import { api } from '../../../lib/client';
import { FLASH_KEY, SHOP_KEY } from '../../../lib/session-keys';
import { PurgeWarning, ShopConfirm } from './ShopConfirm';
import { useFormat } from '../../../lib/i18n/provider';

/** Cửa hàng đã xóa còn khôi phục được, ở trang Cài đặt. Không có thì không hiện gì. */
export function DeletedShops() {
  const t = useTranslations('profile');
  const format = useFormat();
  const [shops, setShops] = useState<DeletedShop[]>([]);
  const [justDeleted, setJustDeleted] = useState<string | null>(null);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [purging, setPurging] = useState<string>();
  const [purged, setPurged] = useState<string>();

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    setJustDeleted(query.get('da-xoa'));
    if (query.get('da-xoa-han')) setPurged(t('deleted.purged'));
    api<DeletedShop[]>('/api/proxy/manage/shops/deleted').then(setShops, setError);
  }, [t]);

  async function restore(id: string) {
    setBusy(id);
    setError(undefined);
    try {
      await api(`/api/proxy/manage/shops/${id}/restore`, { method: 'POST' });
      localStorage.setItem(SHOP_KEY, id);
      sessionStorage.setItem(FLASH_KEY, t('deleted.restored'));
      window.location.assign('/');
    } catch (err) {
      setError(err);
      setBusy(undefined);
    }
  }

  async function purge(shop: DeletedShop, confirm: { name: string; password: string }) {
    await api(`/api/proxy/manage/shops/${shop.id}/purge`, { method: 'POST', json: confirm });
    setShops((list) => list.filter((s) => s.id !== shop.id));
    setPurging(undefined);
    setPurged(t('deleted.purgedName', { name: shop.name }));
  }

  if (!shops.length)
    return (
      <>
        {purged && <StatusNotice>{purged}</StatusNotice>}
        <ErrorBox error={error} />
      </>
    );
  const removed = shops.find((s) => s.id === justDeleted);
  return (
    <section className="card stack" aria-labelledby="deleted-shops-title">
      {removed && <StatusNotice>{t('deleted.removed', { name: removed.name })}</StatusNotice>}
      {purged && <StatusNotice>{purged}</StatusNotice>}
      <h2 id="deleted-shops-title">{t('deleted.title')}</h2>
      <ErrorBox error={error} />
      <ul className="list">
        {shops.map((s) => (
          <li key={s.id} className="stack">
            <div className="actions">
              <span>
                <b>{s.name}</b>
                <br />
                <small className="muted">{t('deleted.until', { date: format.date(s.restoreUntil) })}</small>
              </span>
              <button type="button" className="btn btn--ghost" disabled={!!busy} onClick={() => void restore(s.id)}>
                {busy === s.id ? t('deleted.restoring') : t('deleted.restore')}
              </button>
              {purging !== s.id && (
                <button type="button" className="btn btn--danger" disabled={!!busy} onClick={() => setPurging(s.id)}>
                  {t('deleted.purge')}
                </button>
              )}
            </div>
            {purging === s.id && (
              <ShopConfirm shopName={s.name} submitLabel={t('delete.submitForever')} onSubmit={(c) => purge(s, c)} onCancel={() => setPurging(undefined)}>
                <PurgeWarning name={s.name} />
              </ShopConfirm>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
