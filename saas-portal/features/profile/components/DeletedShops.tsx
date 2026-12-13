'use client';
import type { DeletedShop } from '@saas/schema';
import { useEffect, useState } from 'react';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';
import { api } from '../../../lib/client';
import { FLASH_KEY, SHOP_KEY } from '../../../lib/session-keys';
import { PurgeWarning, ShopConfirm } from './ShopConfirm';

const day = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

/** Cửa hàng đã xóa còn khôi phục được, ở trang Cài đặt. Không có thì không hiện gì. */
export function DeletedShops() {
  const [shops, setShops] = useState<DeletedShop[]>([]);
  const [justDeleted, setJustDeleted] = useState<string | null>(null);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [purging, setPurging] = useState<string>();
  const [purged, setPurged] = useState<string>();

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    setJustDeleted(query.get('da-xoa'));
    if (query.get('da-xoa-han')) setPurged('Đã xóa hẳn cửa hàng.');
    api<DeletedShop[]>('/api/proxy/manage/shops/deleted').then(setShops, setError);
  }, []);

  async function restore(id: string) {
    setBusy(id);
    setError(undefined);
    try {
      await api(`/api/proxy/manage/shops/${id}/restore`, { method: 'POST' });
      localStorage.setItem(SHOP_KEY, id);
      sessionStorage.setItem(FLASH_KEY, 'Đã khôi phục cửa hàng. Khách mở được Mini App như trước.');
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
    setPurged(`Đã xóa hẳn cửa hàng ${shop.name}.`);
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
      {removed && <StatusNotice>Đã xóa cửa hàng {removed.name}.</StatusNotice>}
      {purged && <StatusNotice>{purged}</StatusNotice>}
      <h2 id="deleted-shops-title">Cửa hàng đã xóa</h2>
      <ErrorBox error={error} />
      <ul className="list">
        {shops.map((s) => (
          <li key={s.id} className="stack">
            <div className="actions">
              <span>
                <b>{s.name}</b>
                <br />
                <small className="muted">Khôi phục được đến ngày {day(s.restoreUntil)}, sau đó tự xóa hẳn</small>
              </span>
              <button type="button" className="btn btn--ghost" disabled={!!busy} onClick={() => void restore(s.id)}>
                {busy === s.id ? 'Đang khôi phục…' : 'Khôi phục'}
              </button>
              {purging !== s.id && (
                <button type="button" className="btn btn--danger" disabled={!!busy} onClick={() => setPurging(s.id)}>
                  Xóa hẳn
                </button>
              )}
            </div>
            {purging === s.id && (
              <ShopConfirm shopName={s.name} submitLabel="Xóa vĩnh viễn" onSubmit={(c) => purge(s, c)} onCancel={() => setPurging(undefined)}>
                <PurgeWarning name={s.name} />
              </ShopConfirm>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
