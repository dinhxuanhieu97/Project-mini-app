'use client';
import type { ProductImportResult } from '@saas/schema';
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslations } from 'use-intl';
import { api, failMessage } from '../../../lib/client';
import { SAMPLE_CSV, ignoredText, importSummary, shownErrors } from '../lib/product-csv';
import { useShop } from '../../../components/layout/Shell';
import { LockedButton } from '../../entitlements/components/FeatureLock';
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
  const { shop, canEdit: editor, features, lockReasons } = useShop();
  const canEdit = editor && features.product_csv;
  const t = useTranslations('content');
  const common = useTranslations('common');
  const errorText = useTranslations('errors');
  const [open, setOpen] = useState(false);
  const [csv, setCsv] = useState<string>();
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ProductImportResult>();
  const [done, setDone] = useState<ProductImportResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  /** Tách khỏi lỗi nhập file: khung Nhập có thể đang đóng, hoặc người dùng không có quyền mở (S469). */
  const [exportError, setExportError] = useState<unknown>();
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
    setExportError(undefined);
    try {
      const res = await fetch(`${ENDPOINT}/export`, { headers: { 'x-merchant-id': shop.id } });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(failMessage(res.status, body) ?? errorText('status', { status: res.status }));
      }
      download(await res.text(), 'san-pham.csv');
    } catch (e) {
      setExportError(e);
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
      if (file.size > 400_000) throw new Error(t('csv.tooLarge'));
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

  const errs = preview && shownErrors(preview.errors, t);
  const nothing = preview && !preview.errors.length && !preview.created && !preview.updated;

  return (
    <>
      <div className="actions">
        <button type="button" className="btn btn--ghost" onClick={exportCsv} disabled={busy}>
          {t('csv.export')}
        </button>
        {editor && !features.product_csv && <LockedButton label={common('lock.product_csv')} reason={lockReasons.product_csv} />}
        {canEdit && (
          <button type="button" className="btn btn--ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t('csv.import')}
          </button>
        )}
      </div>
      <ErrorBox error={exportError} />
      {done && (
        <StatusNotice keep>
          {importSummary(done, t)}
        </StatusNotice>
      )}
      {open && canEdit && (
        <section className="card" aria-labelledby="csv-title">
          <h2 id="csv-title">{t('csv.title')}</h2>
          <p className="muted">
            {t('csv.help')}
          </p>
          <div className="actions">
            <label className="btn btn--ghost" style={{ cursor: 'pointer' }}>
              {t('csv.choose')}
              <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={pick} disabled={busy} />
            </label>
            <button type="button" className="btn btn--link" onClick={() => download(SAMPLE_CSV, 'san-pham-mau.csv')}>
              {t('csv.sample')}
            </button>
            {fileName && <span className="muted">{fileName}</span>}
          </div>
          <ErrorBox error={error} />
          {busy && !preview && <p>{t('csv.checking')}</p>}
          {preview && errs && (
            <div className="stack" role="status">
              {preview.errors.length > 0 ? (
                <div className="alert alert--error">
                  <strong>{t('csv.hasErrors', { n: preview.errors.length })}</strong>
                  <ul>
                    {errs.shown.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                    {errs.more > 0 && <li>{t('csv.moreErrors', { n: errs.more })}</li>}
                  </ul>
                </div>
              ) : (
                <div className="alert">{importSummary(preview, t)}</div>
              )}
              {preview.ignoredColumns.length > 0 && <p className="muted">{ignoredText(preview.ignoredColumns, t)}</p>}
              <div className="actions">
                <button type="button" className="btn" onClick={apply} disabled={busy || preview.errors.length > 0 || !!nothing}>
                  {busy ? t('csv.importing') : t('csv.apply')}
                </button>
                <button type="button" className="btn btn--ghost" onClick={reset} disabled={busy}>
                  {common('cancel')}
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
