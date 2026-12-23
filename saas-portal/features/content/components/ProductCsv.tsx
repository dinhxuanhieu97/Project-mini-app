'use client';
import type { ProductImportResult } from '@saas/schema';
import { useRef, useState, type ChangeEvent } from 'react';
import { api } from '../../../lib/client';
import { SAMPLE_CSV, ignoredText, importSummary, shownErrors } from '../lib/product-csv';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';

const ENDPOINT = '/api/proxy/manage/products';

function download(text: string, name: string) {
  const url = window.URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.URL.revokeObjectURL(url);
}

/** Nút xuất, nhập CSV ở trang Sản phẩm. Nhập luôn xem trước rồi mới ghi. */
export function ProductCsv({ onImported }: { onImported: () => void }) {
  const { shop, canEdit } = useShop();
  const [open, setOpen] = useState(false);
  const [csv, setCsv] = useState<string>();
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ProductImportResult>();
  const [done, setDone] = useState<ProductImportResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const input = useRef<HTMLInputElement>(null);

  const reset = () => {
    setCsv(undefined);
    setFileName('');
    setPreview(undefined);
    setError(undefined);
    if (input.current) input.current.value = '';
  };

  async function exportCsv() {
    setBusy(true);
    setError(undefined);
    try {
      const res = await fetch(`${ENDPOINT}/export`, { headers: { 'x-merchant-id': shop.id } });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message ?? `Lỗi ${res.status}`);
      }
      download(await res.text(), 'san-pham.csv');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    reset();
    setDone(undefined);
    setFileName(file.name);
    setBusy(true);
    try {
      if (file.size > 400_000) throw new Error('File quá lớn: tối đa khoảng 400 KB (500 sản phẩm).');
      const text = await file.text();
      setCsv(text);
      setPreview(await api<ProductImportResult>(`${ENDPOINT}/import`, { method: 'POST', json: { csv: text, apply: false }, merchantId: shop.id }));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!csv) return;
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<ProductImportResult>(`${ENDPOINT}/import`, { method: 'POST', json: { csv, apply: true }, merchantId: shop.id });
      if (r.applied) {
        setDone(r);
        reset();
        onImported();
      } else setPreview(r);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const errs = preview && shownErrors(preview.errors);
  const nothing = preview && !preview.errors.length && !preview.created && !preview.updated;

  return (
    <>
      <div className="actions">
        <button type="button" className="btn btn--ghost" onClick={exportCsv} disabled={busy}>
          Xuất CSV
        </button>
        {canEdit && (
          <button type="button" className="btn btn--ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
            Nhập CSV
          </button>
        )}
      </div>
      {done && (
        <StatusNotice>
          {importSummary(done)}
        </StatusNotice>
      )}
      {open && canEdit && (
        <section className="card" aria-labelledby="csv-title">
          <h2 id="csv-title">Nhập sản phẩm từ file CSV</h2>
          <p className="muted">
            Lưu bảng tính Excel hoặc Google Sheets thành CSV. Bắt buộc có hai cột “Tên sản phẩm” và “Giá bán”. Sản phẩm trùng tên sẽ được cập nhật, tên mới sẽ được thêm. Cột có trong file ghi đè dữ liệu hiện có;
            cột không có thì giữ nguyên. Ảnh và số còn không nhập bằng CSV: ảnh thêm ở từng sản phẩm, số còn giữ nguyên. Bạn xem kết quả trước khi ghi.
          </p>
          <div className="actions">
            <label className="btn btn--ghost" style={{ cursor: 'pointer' }}>
              Chọn file CSV
              <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={pick} disabled={busy} />
            </label>
            <button type="button" className="btn btn--link" onClick={() => download(SAMPLE_CSV, 'san-pham-mau.csv')}>
              Tải file mẫu
            </button>
            {fileName && <span className="muted">{fileName}</span>}
          </div>
          <ErrorBox error={error} />
          {busy && !preview && <p>Đang kiểm tra file…</p>}
          {preview && errs && (
            <div className="stack" role="status">
              {preview.errors.length > 0 ? (
                <div className="alert alert--error">
                  <strong>Chưa nhập được: file có {preview.errors.length} lỗi. Sửa file rồi chọn lại.</strong>
                  <ul>
                    {errs.shown.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                    {errs.more > 0 && <li>Và {errs.more} lỗi khác.</li>}
                  </ul>
                </div>
              ) : (
                <div className="alert">{importSummary(preview)}</div>
              )}
              {ignoredText(preview.ignoredColumns) && <p className="muted">{ignoredText(preview.ignoredColumns)}</p>}
              <div className="actions">
                <button type="button" className="btn" onClick={apply} disabled={busy || preview.errors.length > 0 || !!nothing}>
                  {busy ? 'Đang nhập…' : 'Nhập vào cửa hàng'}
                </button>
                <button type="button" className="btn btn--ghost" onClick={reset} disabled={busy}>
                  Hủy
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
