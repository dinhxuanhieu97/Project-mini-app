'use client';
import { LOW_STOCK } from '@saas/blocks';
import { MAX_STOCK, type StockInput, type StockLevel } from '@saas/schema';
import { useRef, useState, type FormEvent } from 'react';
import { Icon } from '../../../components/ui/IconButton';
import { QuantityInput } from '../../../components/ui/QuantityInput';
import { ApiFail, api } from '../../../lib/client';
import { useUnsaved } from '../../../lib/useUnsaved';
import { levelKey, stockTone } from '../lib/stock';

const number = (n: number) => n.toLocaleString('vi-VN');

function Tag({ quantity }: { quantity: number }) {
  const tone = stockTone(quantity, LOW_STOCK);
  return tone ? <span className={`badge badge--stock-${tone}`}>{tone === 'out' ? 'Hết hàng' : 'Sắp hết'}</span> : null;
}

interface Product {
  id: string;
  title: string;
  data: Record<string, unknown>;
  stock?: StockLevel[] | null;
}

/**
 * Số còn của một sản phẩm ngay trong danh sách, sửa tại chỗ. Sản phẩm không theo dõi thì không hiện gì.
 * `onStale`: số trên máy chủ vừa đổi, nơi dùng tải lại danh sách; số đang gõ được giữ nguyên.
 */
export function StockEditor<T extends Product>({ item, canEdit, merchantId, onSaved, onStale }: { item: T; canEdit: boolean; merchantId: string; onSaved: (item: T) => void; onStale: () => Promise<unknown> }) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);
  const box = useRef<HTMLFormElement>(null);

  const variants = (item.data.variants as { id: string; name: string }[] | undefined) ?? [];
  const left = new Map((item.stock ?? []).map((l) => [levelKey(l.variantId), l.quantity]));
  const rows = (variants.length ? variants : [{ id: null, name: '' }]).map((v) => {
    const key = levelKey(v.id);
    const saved = left.get(key) ?? null;
    return { key, variantId: v.id, name: v.name, saved, text: drafts[key] ?? (saved === null ? '' : String(saved)) };
  });
  const changed = rows.filter((r) => r.text !== (r.saved === null ? '' : String(r.saved)));
  const dirty = changed.length > 0;
  useUnsaved(dirty);
  if (!item.stock) return null;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !dirty) return;
    setBusy(true);
    setError(undefined);
    const json: StockInput = { track: true, levels: changed.map((r) => ({ variantId: r.variantId, quantity: Number(r.text), seen: r.saved })) };
    try {
      onSaved(await api<T>(`/api/proxy/manage/products/${item.id}/stock`, { method: 'PUT', json, merchantId }));
      setDrafts({});
      setDone(true);
      // Nút Lưu biến mất: giữ con trỏ trong ô này, nhưng không vào ô số để điện thoại khỏi bật bàn phím.
      box.current?.focus();
    } catch (err) {
      setError(err instanceof ApiFail ? (err.issues[0]?.message ?? err.message) : 'Chưa lưu được. Thử lại.');
      if (err instanceof ApiFail && err.code === 'STOCK_CHANGED') await onStale().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  const edit = (key: string, text: string) => {
    setDone(false);
    setDrafts((d) => ({ ...d, [key]: text }));
  };
  const cancel = () => {
    setDrafts({});
    setError(undefined);
    box.current?.focus();
  };

  const total = rows.reduce((sum, r) => sum + (r.saved ?? 0), 0);
  const out = rows.filter((r) => r.saved === 0).length;
  const low = rows.some((r) => r.saved !== null && stockTone(r.saved, LOW_STOCK) === 'low');
  const listId = `stock-${item.id}`;
  return (
    <form className="stock" ref={box} tabIndex={-1} onSubmit={save} aria-label={`Số còn của ${item.title}`}>
      {variants.length > 0 ? (
        <div className="stock__head">
          <button type="button" className="stock__toggle" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
            <span>
              Còn <strong>{number(total)}</strong>
            </span>
            <Icon icon="chevron" />
          </button>
          {out === rows.length ? <Tag quantity={0} /> : out > 0 ? <span className="badge badge--stock-out">{out} biến thể hết</span> : low && <Tag quantity={1} />}
        </div>
      ) : (
        <div className="stock__line">
          <span>Còn</span>
          {canEdit ? <QuantityInput label={`Số còn của ${item.title}`} max={MAX_STOCK} value={rows[0]!.text} onChange={(t) => edit('', t)} /> : <strong>{number(rows[0]!.saved ?? 0)}</strong>}
          <Tag quantity={rows[0]!.saved ?? 0} />
        </div>
      )}
      {variants.length > 0 && open && (
        <ul className="stock__rows" id={listId}>
          {rows.map((r) => (
            <li key={r.key} className="stock__line">
              <span className="stock__name">
                {r.name}
                {r.saved !== null && <Tag quantity={r.saved} />}
              </span>
              {canEdit ? <QuantityInput label={`Số còn của ${item.title}, ${r.name}`} max={MAX_STOCK} value={r.text} onChange={(t) => edit(r.key, t)} /> : <strong>{r.saved === null ? 'Chưa nhập' : number(r.saved)}</strong>}
            </li>
          ))}
        </ul>
      )}
      {dirty && (
        <div className="actions stock__actions">
          <button className="btn" disabled={busy || changed.some((r) => r.text === '')}>
            {busy ? 'Đang lưu…' : 'Lưu'}
          </button>
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={cancel}>
            Hủy
          </button>
        </div>
      )}
      <span className={done && !dirty ? 'stock__done' : 'sr-only'} role="status">
        {done && !dirty && 'Đã lưu'}
      </span>
      {error && (
        <p className="field-error stock__error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
