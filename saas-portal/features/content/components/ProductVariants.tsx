'use client';
import { digits, type StockForm } from '../lib/stock';
import { MAX_VARIANTS, lowestPrice, newVariantId, type VariantRow } from '../lib/variants';

/** Danh sách biến thể (cỡ, màu, dung tích...) của một sản phẩm, mỗi biến thể một giá, và số còn khi có `stock`. */
export function ProductVariants({ rows, onChange, stock, onStock }: { rows: VariantRow[]; onChange: (rows: VariantRow[]) => void; stock?: StockForm; onStock: (stock: StockForm) => void }) {
  const patch = (id: string, change: Partial<VariantRow>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const low = lowestPrice(rows);
  return (
    <div className="field form-cols__full" role="group" aria-labelledby="variants-title">
      <span id="variants-title">
        Biến thể ({rows.length}/{MAX_VARIANTS})
      </span>
      <small className="muted">
        Dùng khi sản phẩm có nhiều lựa chọn như cỡ, màu hay dung tích. Khách chọn một biến thể trước khi thêm vào giỏ. Có biến thể thì giá bán, giá gốc và quy cách của sản phẩm
        không dùng nữa (mỗi biến thể có tên và giá riêng): danh sách hiện “Từ” giá thấp nhất.
      </small>
      {rows.map((r, i) => (
        <div className={stock ? 'variant-row variant-row--stock' : 'variant-row'} key={r.id}>
          <input
            value={r.name}
            maxLength={40}
            placeholder="Tên biến thể, ví dụ Size M"
            aria-label={`Tên biến thể ${i + 1}`}
            onChange={(e) => patch(r.id, { name: e.target.value })}
          />
          <input
            value={r.price}
            inputMode="numeric"
            placeholder="Giá (đ)"
            aria-label={`Giá biến thể ${i + 1} (đ)`}
            onChange={(e) => patch(r.id, { price: e.target.value })}
          />
          {stock && (
            <label className="variant-row__stock">
              <span>Còn</span>
              <input
                value={stock.levels[r.id]?.text ?? ''}
                inputMode="numeric"
                required
                aria-label={`Số còn của biến thể ${i + 1}`}
                onChange={(e) => onStock({ ...stock, levels: { ...stock.levels, [r.id]: { seen: stock.levels[r.id]?.seen ?? null, text: digits(e.target.value) } } })}
              />
            </label>
          )}
          <button type="button" className="btn btn--link" aria-label={`Bỏ biến thể ${i + 1}`} onClick={() => onChange(rows.filter((x) => x.id !== r.id))}>
            Bỏ
          </button>
        </div>
      ))}
      {rows.length < MAX_VARIANTS && (
        <div>
          <button type="button" className="btn btn--ghost" onClick={() => onChange([...rows, { id: newVariantId(), name: '', price: '' }])}>
            Thêm biến thể
          </button>
        </div>
      )}
      {rows.length > 0 && low !== undefined && <small className="muted">Khách sẽ thấy “Từ {low.toLocaleString('vi-VN')}đ”.</small>}
    </div>
  );
}
