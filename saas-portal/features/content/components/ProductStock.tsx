'use client';
import { MAX_STOCK } from '@saas/schema';
import { useTranslations } from 'use-intl';
import { QuantityInput } from '../../../components/ui/QuantityInput';
import type { StockForm } from '../lib/stock';

/** Công tắc theo dõi số lượng trong form sản phẩm. Có biến thể thì số nhập ở từng biến thể. */
export function ProductStock({ form, hasVariants, onChange }: { form: StockForm; hasVariants: boolean; onChange: (form: StockForm) => void }) {
  const t = useTranslations('content');
  const ex = useTranslations('common.example');
  return (
    <div className="stock-form form-cols__full">
      <div className="switch-row">
        <div className="switch-row__text">
          <strong id="stock-title">{t('stock.track')}</strong>
          <p className="muted" id="stock-desc">
            {t(form.track ? 'stock.on' : 'stock.off')}
          </p>
        </div>
        <button type="button" role="switch" className="switch" aria-checked={form.track} aria-labelledby="stock-title" aria-describedby="stock-desc" onClick={() => onChange({ ...form, track: !form.track })} />
      </div>
      {!form.track && form.saved && (
        <p className="alert alert--warn" role="status">
          {t('stock.willClear')}
        </p>
      )}
      {form.track &&
        (hasVariants ? (
          <p className="muted">{t('stock.perVariant')}</p>
        ) : (
          <div className="field">
            <span aria-hidden="true">{t('stock.label')}</span>
            <QuantityInput
              label={t('stock.label')}
              max={MAX_STOCK}
              required
              placeholder={ex('number', { n: 20 })}
              value={form.levels['']?.text ?? ''}
              onChange={(text) => onChange({ ...form, levels: { ...form.levels, '': { seen: form.levels['']?.seen ?? null, text } } })}
            />
          </div>
        ))}
    </div>
  );
}
