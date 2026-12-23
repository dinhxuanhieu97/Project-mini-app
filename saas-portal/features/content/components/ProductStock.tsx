'use client';
import { MAX_STOCK } from '@saas/schema';
import { QuantityInput } from '../../../components/ui/QuantityInput';
import type { StockForm } from '../lib/stock';

/** Công tắc theo dõi số lượng trong form sản phẩm. Có biến thể thì số nhập ở từng biến thể. */
export function ProductStock({ form, hasVariants, onChange }: { form: StockForm; hasVariants: boolean; onChange: (form: StockForm) => void }) {
  return (
    <div className="stock-form form-cols__full">
      <div className="switch-row">
        <div className="switch-row__text">
          <strong id="stock-title">Theo dõi số lượng còn</strong>
          <p className="muted" id="stock-desc">
            {form.track
              ? 'Khách đặt thì số tự trừ, hủy đơn thì tự cộng lại. Về 0 thì khách thấy “Hết hàng” và không đặt được.'
              : 'Đang tắt: khách đặt bao nhiêu cũng được.'}
          </p>
        </div>
        <button type="button" role="switch" className="switch" aria-checked={form.track} aria-labelledby="stock-title" aria-describedby="stock-desc" onClick={() => onChange({ ...form, track: !form.track })} />
      </div>
      {!form.track && form.saved && (
        <p className="alert alert--warn" role="status">
          Bấm Lưu thì số còn đang có sẽ bị xóa. Bật lại sau này phải nhập số từ đầu.
        </p>
      )}
      {form.track &&
        (hasVariants ? (
          <p className="muted">Nhập số còn của từng biến thể ở phần Biến thể bên trên.</p>
        ) : (
          <div className="field">
            <span aria-hidden="true">Số còn *</span>
            <QuantityInput
              label="Số còn"
              max={MAX_STOCK}
              required
              value={form.levels['']?.text ?? ''}
              onChange={(text) => onChange({ ...form, levels: { ...form.levels, '': { seen: form.levels['']?.seen ?? null, text } } })}
            />
          </div>
        ))}
    </div>
  );
}
