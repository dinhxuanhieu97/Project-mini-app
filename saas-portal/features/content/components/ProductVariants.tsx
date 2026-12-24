'use client';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../../lib/i18n/provider';
import { digits, type StockForm } from '../lib/stock';
import { MAX_VARIANTS, lowestPrice, newVariantId, type VariantRow } from '../lib/variants';

/** Danh sách biến thể (cỡ, màu, dung tích...) của một sản phẩm, mỗi biến thể một giá, và số còn khi có `stock`. */
export function ProductVariants({ rows, onChange, stock, onStock }: { rows: VariantRow[]; onChange: (rows: VariantRow[]) => void; stock?: StockForm; onStock: (stock: StockForm) => void }) {
  const t = useTranslations('content');
  const ex = useTranslations('common.example');
  const format = useFormat();
  const patch = (id: string, change: Partial<VariantRow>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const low = lowestPrice(rows);
  return (
    <div className="field form-cols__full" role="group" aria-labelledby="variants-title">
      <span id="variants-title">
        {t('variants.title', { n: rows.length, max: MAX_VARIANTS })}
      </span>
      <small className="muted">
        {t('variants.help')}
      </small>
      {rows.map((r, i) => (
        <div className={stock ? 'variant-row variant-row--stock' : 'variant-row'} key={r.id}>
          <input
            value={r.name}
            aria-required
            maxLength={40}
            placeholder={t('variants.namePlaceholder')}
            aria-label={t('variants.name', { n: i + 1 })}
            onChange={(e) => patch(r.id, { name: e.target.value })}
          />
          <input
            value={r.price}
            aria-required
            inputMode="numeric"
            placeholder={t('variants.pricePlaceholder')}
            aria-label={t('variants.price', { n: i + 1 })}
            onChange={(e) => patch(r.id, { price: e.target.value })}
          />
          {stock && (
            <label className="variant-row__stock">
              <span>{t('variants.left')}</span>
              <input
                value={stock.levels[r.id]?.text ?? ''}
                placeholder={ex('number', { n: 20 })}
                inputMode="numeric"
                required
                aria-label={t('variants.stock', { n: i + 1 })}
                onChange={(e) => onStock({ ...stock, levels: { ...stock.levels, [r.id]: { seen: stock.levels[r.id]?.seen ?? null, text: digits(e.target.value) } } })}
              />
            </label>
          )}
          <button type="button" className="btn btn--link" aria-label={t('variants.removeNth', { n: i + 1 })} onClick={() => onChange(rows.filter((x) => x.id !== r.id))}>
            {t('variants.remove')}
          </button>
        </div>
      ))}
      {rows.length < MAX_VARIANTS && (
        <div>
          <button type="button" className="btn btn--ghost" onClick={() => onChange([...rows, { id: newVariantId(), name: '', price: '' }])}>
            {t('variants.add')}
          </button>
        </div>
      )}
      {rows.length > 0 && low !== undefined && <small className="muted">{t('variants.lowest', { price: format.vnd(low) })}</small>}
    </div>
  );
}
