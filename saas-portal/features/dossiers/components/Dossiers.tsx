'use client';
import { DOSSIER_STATUSES, DOSSIER_STATUS_LABELS, type DossierImportResult, type DossierStatus, type ManageDossier } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiFail, api } from '../../../lib/client';
import { confirmDiscard } from '../../../lib/dirty';
import { useUnsaved } from '../../../lib/useUnsaved';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';
import { canHandle } from '../../feedback/lib/feedback';
import { ignoredText, shownErrors } from '../../content/lib/product-csv';
import {
  FIELD_ORDER, SAMPLE_CSV, STATUS_FILTERS, STATUS_HELP, checkForm, emptyDossiers, emptyForm, formOf, importButton, importSummary, isLate,
  noteLabel, noteRequired, sameForm, toInput, viDate, type DossierErrors, type DossierField, type DossierForm,
} from '../lib/dossiers';

interface Page {
  items: ManageDossier[];
  nextBefore?: string;
}

const BASE = '/api/proxy/manage/dossiers';
const WIDE = '(min-width: 768px)';

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return wide;
}

function download(text: string, name: string) {
  const url = window.URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.URL.revokeObjectURL(url);
}

function StatusBadge({ d }: { d: Pick<ManageDossier, 'status' | 'dueOn'> }) {
  return (
    <span className="dossier__badges">
      <span className={`badge badge--dos-${d.status}`}>{DOSSIER_STATUS_LABELS[d.status]}</span>
      {isLate(d) && <span className="badge badge--dos-late">Trễ hẹn</span>}
    </span>
  );
}

/** Thêm hoặc sửa một hồ sơ. Nhân viên chỉ xem. */
function Editor({ merchantId, dossier, manager, onSaved, onDeleted, onBack }: {
  merchantId: string;
  dossier?: ManageDossier;
  manager: boolean;
  onSaved: (d: ManageDossier, created: boolean) => void;
  onDeleted: (d: ManageDossier) => void;
  onBack: () => void;
}) {
  const [initial] = useState<DossierForm>(() => (dossier ? formOf(dossier) : emptyForm()));
  const [form, setForm] = useState<DossierForm>(initial);
  const [errors, setErrors] = useState<DossierErrors>({});
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const dirty = manager && !sameForm(form, initial);
  useUnsaved(dirty);
  useEffect(() => heading.current?.focus(), []);

  const set = (field: DossierField, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined, ...(field === 'status' ? { note: undefined } : {}), ...(field === 'receivedOn' ? { dueOn: undefined } : {}) }));
  };
  const focusFirst = (found: DossierErrors) => {
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) requestAnimationFrame(() => document.getElementById(`dos-${first}`)?.focus());
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!manager || busy) return;
    const found = checkForm(form);
    setErrors(found);
    setError(undefined);
    if (Object.values(found).some(Boolean)) return focusFirst(found);
    setBusy(true);
    try {
      const saved = await api<ManageDossier>(dossier ? `${BASE}/${dossier.id}` : BASE, { method: dossier ? 'PUT' : 'POST', json: toInput(form), merchantId });
      onSaved(saved, !dossier);
    } catch (err) {
      const fieldIssues: DossierErrors = {};
      if (err instanceof ApiFail) for (const i of err.issues) if (typeof i.path[0] === 'string' && i.path[0] in form) fieldIssues[i.path[0] as DossierField] ??= i.message;
      if (Object.keys(fieldIssues).length) {
        setErrors(fieldIssues);
        focusFirst(fieldIssues);
      } else setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!dossier) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`${BASE}/${dossier.id}`, { method: 'DELETE', merchantId });
      onDeleted(dossier);
    } catch (err) {
      setError(err);
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  }

  const control = (field: DossierField) => ({
    id: `dos-${field}`,
    name: field,
    value: form[field],
    'aria-invalid': !!errors[field],
    'aria-describedby': [errors[field] ? `dos-${field}-error` : '', `dos-${field}-hint`].filter(Boolean).join(' ') || undefined,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(field, e.target.value),
  });
  const fieldError = (field: DossierField) => errors[field] && <p className="field-error" id={`dos-${field}-error`}>{errors[field]}</p>;
  const title = dossier ? `Hồ sơ ${dossier.code}` : 'Thêm hồ sơ';

  return (
    <div className="stack">
      <div className="head">
        <button type="button" className="btn btn--ghost" onClick={() => confirmDiscard(dirty) && onBack()}>
          ‹ Quay lại danh sách
        </button>
      </div>
      <form className="card stack dossier-form" onSubmit={save} noValidate>
        <div className="order__head">
          <h2 ref={heading} tabIndex={-1}>{title}</h2>
          {dossier && <StatusBadge d={dossier} />}
        </div>
        {!manager && <p className="muted">Chỉ chủ cửa hàng và quản lý sửa được hồ sơ.</p>}
        <fieldset className="dossier-form__body" disabled={!manager || busy}>
          <div className="dossier-form__grid">
            <div className="field">
              <label htmlFor="dos-code"><span>Mã biên nhận</span></label>
              <input {...control('code')} maxLength={60} autoComplete="off" spellCheck={false} placeholder="Ví dụ: H56.241221-0001" />
              <p className="muted dossier-form__hint" id="dos-code-hint">In trên giấy biên nhận. Người dân nhập mã này để tra.</p>
              {fieldError('code')}
            </div>
            <div className="field">
              <label htmlFor="dos-phoneLast4"><span>4 số cuối điện thoại người nộp</span></label>
              <input {...control('phoneLast4')} inputMode="numeric" maxLength={4} autoComplete="off" placeholder="Ví dụ: 5678"
                onChange={(e) => set('phoneLast4', e.target.value.replace(/\D/g, '').slice(0, 4))} />
              <p className="muted dossier-form__hint" id="dos-phoneLast4-hint">Người dân nhập kèm mã để chứng minh là hồ sơ của mình.</p>
              {fieldError('phoneLast4')}
            </div>
          </div>
          <div className="field">
            <label htmlFor="dos-procedureName"><span>Tên thủ tục</span></label>
            <input {...control('procedureName')} maxLength={200} placeholder="Ví dụ: Cấp bản sao trích lục khai sinh" />
            {fieldError('procedureName')}
          </div>
          <div className="dossier-form__grid">
            <div className="field">
              <label htmlFor="dos-receivedOn"><span>Ngày nhận</span></label>
              <input {...control('receivedOn')} type="date" />
              {fieldError('receivedOn')}
            </div>
            <div className="field">
              <label htmlFor="dos-dueOn"><span>Ngày hẹn trả (không bắt buộc)</span></label>
              <input {...control('dueOn')} type="date" min={form.receivedOn || undefined} />
              {fieldError('dueOn')}
            </div>
          </div>
          <fieldset className="dossier-form__status" aria-describedby={errors.status ? 'dos-status-error' : undefined}>
            <legend>Trạng thái</legend>
            <div className="dossier-form__choices">
              {DOSSIER_STATUSES.map((s) => (
                <label key={s} className="dossier-choice">
                  <input type="radio" name="status" value={s} checked={form.status === s} onChange={() => set('status', s)} />
                  <span>
                    <strong>{DOSSIER_STATUS_LABELS[s]}</strong>
                    <small>{STATUS_HELP[s]}</small>
                  </span>
                </label>
              ))}
            </div>
            {fieldError('status')}
          </fieldset>
          <div className="field">
            <label htmlFor="dos-note"><span>{noteLabel(form.status)}{noteRequired(form.status) ? '' : ' (không bắt buộc)'}</span></label>
            <textarea {...control('note')} rows={3} maxLength={500}
              placeholder={form.status === 'supplement' ? 'Ví dụ: Mang thêm bản chính CCCD và sổ hộ khẩu.' : form.status === 'rejected' ? 'Ví dụ: Hồ sơ không thuộc thẩm quyền của xã.' : 'Ví dụ: Mang giấy biên nhận khi đến nhận.'} />
            <p className="muted dossier-form__hint" id="dos-note-hint">Người dân đọc được câu này khi tra.</p>
            {fieldError('note')}
          </div>
          <div className="field">
            <label htmlFor="dos-applicantName"><span>Người nộp (không bắt buộc)</span></label>
            <input {...control('applicantName')} maxLength={80} autoComplete="off" />
            <p className="muted dossier-form__hint" id="dos-applicantName-hint">Chỉ cơ quan thấy, để tìm hồ sơ. Người tra không thấy tên.</p>
            {fieldError('applicantName')}
          </div>
        </fieldset>
        <ErrorBox error={error} />
        {manager && (
          <div className="actions">
            <button type="submit" className="btn" disabled={busy}>
              {busy ? 'Đang lưu…' : dossier ? 'Lưu thay đổi' : 'Thêm hồ sơ'}
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => confirmDiscard(dirty) && onBack()}>
              Hủy
            </button>
            {dossier && !confirmDelete && (
              <button type="button" className="btn btn--ghost btn--danger-text dossier-form__delete" disabled={busy} onClick={() => setConfirmDelete(true)}>
                Xóa hồ sơ
              </button>
            )}
          </div>
        )}
        {dossier && confirmDelete && (
          <div className="alert alert--error stack" role="alertdialog" aria-labelledby="dos-delete-title">
            <strong id="dos-delete-title">Xóa hồ sơ {dossier.code}?</strong>
            <p>Người dân sẽ không tra được hồ sơ này nữa. Không khôi phục được.</p>
            <div className="actions">
              <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void remove()}>
                {busy ? 'Đang xóa…' : 'Xóa hẳn'}
              </button>
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setConfirmDelete(false)} autoFocus>
                Không xóa
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}

/** Thêm nhiều hồ sơ từ file Excel (lưu dạng CSV). Luôn xem trước, có lỗi thì không ghi dòng nào. */
function ImportPanel({ merchantId, onImported, onClose }: { merchantId: string; onImported: (r: DossierImportResult) => void; onClose: () => void }) {
  const [csv, setCsv] = useState<string>();
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<DossierImportResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const reset = () => {
    setCsv(undefined);
    setFileName('');
    setPreview(undefined);
    setError(undefined);
    if (input.current) input.current.value = '';
  };

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    reset();
    setFileName(file.name);
    setBusy(true);
    try {
      if (file.size > 400_000) throw new Error('File quá lớn: tối đa khoảng 400 KB (500 hồ sơ). Chia thành nhiều file.');
      const text = await file.text();
      setCsv(text);
      setPreview(await api<DossierImportResult>(`${BASE}/import`, { method: 'POST', json: { csv: text, apply: false }, merchantId }));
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
      const r = await api<DossierImportResult>(`${BASE}/import`, { method: 'POST', json: { csv, apply: true }, merchantId });
      if (r.applied) onImported(r);
      else setPreview(r);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const errs = preview && shownErrors(preview.errors);
  const nothing = preview && !preview.errors.length && !preview.created && !preview.updated;
  return (
    <section className="card stack" aria-labelledby="dos-import-title">
      <h2 id="dos-import-title" ref={heading} tabIndex={-1}>Thêm nhiều hồ sơ từ file Excel</h2>
      <p className="muted">
        Trong Excel, chọn Lưu thành “CSV UTF-8”. Cần các cột “Mã biên nhận”, “Tên thủ tục”, “Ngày nhận” và “Số điện thoại” (số đầy đủ hoặc 4 số cuối; chỉ 4 số
        cuối được lưu). Mã đã có thì hồ sơ được cập nhật, mã mới thì được thêm. Bạn xem kết quả trước khi nhập.
      </p>
      <div className="actions">
        <label className={`btn btn--ghost${busy ? ' is-disabled' : ''}`}>
          Chọn file
          <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={pick} disabled={busy} />
        </label>
        <button type="button" className="btn btn--link" onClick={() => download(SAMPLE_CSV, 'ho-so-mau.csv')}>
          Tải file mẫu
        </button>
        {fileName && <span className="muted dossier-import__file">{fileName}</span>}
      </div>
      <ErrorBox error={error} />
      {busy && !preview && <p role="status">Đang kiểm tra file…</p>}
      {preview && errs && (
        <div className="stack" role="status">
          {preview.errors.length > 0 ? (
            <div className="alert alert--error">
              <strong>Chưa nhập được: file có {preview.errors.length} lỗi. Sửa file rồi chọn lại.</strong>
              <ul>
                {errs.shown.map((t, i) => <li key={i}>{t}</li>)}
                {errs.more > 0 && <li>Và {errs.more} lỗi khác.</li>}
              </ul>
            </div>
          ) : (
            <div className="alert">{importSummary(preview)}</div>
          )}
          {ignoredText(preview.ignoredColumns) && <p className="muted">{ignoredText(preview.ignoredColumns)}</p>}
        </div>
      )}
      <div className="actions">
        {preview && (
          <button type="button" className="btn" onClick={() => void apply()} disabled={busy || preview.errors.length > 0 || !!nothing}>
            {busy ? 'Đang nhập…' : importButton(preview)}
          </button>
        )}
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={onClose}>
          {preview ? 'Hủy' : 'Đóng'}
        </button>
      </div>
    </section>
  );
}

type Mode = { kind: 'list' } | { kind: 'new' } | { kind: 'edit'; dossier: ManageDossier } | { kind: 'import' };

export function Dossiers() {
  const { shop } = useShop();
  const m = shop.id;
  const manager = canHandle(shop.role);
  const wide = useWide();
  const [filter, setFilter] = useState<DossierStatus | ''>('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState<Page>();
  const [older, setOlder] = useState<ManageDossier[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const [notice, setNotice] = useState<string>();
  const latest = useRef(0);

  const fetchPage = useCallback(
    (before?: string) => {
      const params = new URLSearchParams({ ...(filter ? { status: filter } : {}), ...(q ? { q } : {}), ...(before ? { before } : {}) });
      return api<Page>(`${BASE}${params.size ? `?${params}` : ''}`, { merchantId: m });
    },
    [filter, q, m],
  );

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const p = await fetchPage();
      if (ticket !== latest.current) return;
      setPage(p);
      setOlder([]);
      setOlderCursor(undefined);
      setError(undefined);
    } catch (e) {
      if (ticket === latest.current) setError(e);
    }
  }, [fetchPage]);

  useEffect(() => {
    setPage(undefined);
    void load();
  }, [load]);

  const items = [...(page?.items ?? []), ...older.filter((o) => !page?.items.some((p) => p.id === o.id))];
  const cursor = olderCursor === undefined ? page?.nextBefore : olderCursor;

  async function more() {
    setBusy(true);
    try {
      const p = await fetchPage(cursor!);
      setOlder((list) => [...list, ...p.items]);
      setOlderCursor(p.nextBefore ?? null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const backToList = (message?: string) => {
    setMode({ kind: 'list' });
    setNotice(message);
    void load();
  };

  if (mode.kind === 'new' || mode.kind === 'edit') {
    return (
      <Editor
        key={mode.kind === 'edit' ? mode.dossier.id : 'new'}
        merchantId={m}
        dossier={mode.kind === 'edit' ? mode.dossier : undefined}
        manager={manager}
        onBack={() => setMode({ kind: 'list' })}
        onSaved={(d, created) => backToList(`${created ? 'Đã thêm' : 'Đã lưu'} hồ sơ ${d.code}. Người dân tra được ngay.`)}
        onDeleted={(d) => backToList(`Đã xóa hồ sơ ${d.code}.`)}
      />
    );
  }

  const openButton = (d: ManageDossier) => (
    <button type="button" className="btn btn--ghost" onClick={() => setMode({ kind: 'edit', dossier: d })} aria-label={`${manager ? 'Sửa' : 'Xem'} hồ sơ ${d.code}`}>
      {manager ? 'Sửa' : 'Xem'}
    </button>
  );
  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    setQ(search.trim());
  };

  return (
    <div className="stack dossier-page">
      <div className="head">
        <h1>Hồ sơ</h1>
        {manager && mode.kind === 'list' && (
          <div className="actions">
            <button type="button" className="btn btn--ghost" onClick={() => { setNotice(undefined); setMode({ kind: 'import' }); }}>
              Thêm nhiều hồ sơ từ file Excel
            </button>
            <button type="button" className="btn" onClick={() => { setNotice(undefined); setMode({ kind: 'new' }); }}>
              Thêm hồ sơ
            </button>
          </div>
        )}
      </div>
      <p className="muted">
        Người dân tra hồ sơ trong Mini App bằng mã biên nhận và 4 số cuối điện thoại. Để người dân thấy chỗ tra, vào{' '}
        <Link href="/builder">Giao diện</Link> thêm trang “Tra cứu hồ sơ” vào thanh dưới hoặc vào một nút ở trang chủ.
      </p>
      {notice && <StatusNotice onDismiss={() => setNotice(undefined)}>{notice}</StatusNotice>}
      {mode.kind === 'import' && (
        <ImportPanel merchantId={m} onClose={() => setMode({ kind: 'list' })} onImported={(r) => backToList(`Đã nhập file: ${importSummary(r).replace(/^./, (c) => c.toLowerCase())}`)} />
      )}
      <form className="dossier-search" role="search" onSubmit={submitSearch}>
        <label htmlFor="dos-search" className="sr-only">Tìm theo mã biên nhận hoặc tên người nộp</label>
        <input id="dos-search" type="search" value={search} placeholder="Tìm theo mã hoặc tên người nộp" maxLength={80}
          onChange={(e) => {
            setSearch(e.target.value);
            if (!e.target.value) setQ('');
          }} />
        <button type="submit" className="btn btn--ghost">Tìm</button>
      </form>
      <div className="tabs" role="group" aria-label="Lọc theo trạng thái">
        {STATUS_FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
            {f.label}
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {error && !page ? (
        <button type="button" className="btn btn--ghost" onClick={() => void load()}>Thử lại</button>
      ) : !page ? (
        <p role="status">Đang tải hồ sơ…</p>
      ) : !items.length ? (
        <div className="card muted">{emptyDossiers(filter, q)}</div>
      ) : wide ? (
        <div className="card dossier__table">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Mã biên nhận</th>
                <th scope="col">Thủ tục</th>
                <th scope="col">Ngày nhận</th>
                <th scope="col">Hẹn trả</th>
                <th scope="col">Trạng thái</th>
                <th scope="col"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((d) => (
                <tr key={d.id}>
                  <td className="dossier__code"><strong>{d.code}</strong></td>
                  <td className="dossier__cell">
                    <span className="dossier__procedure">{d.procedureName}</span>
                    {d.applicantName && <span className="muted dossier__applicant">{d.applicantName}</span>}
                  </td>
                  <td className="dossier__date">{viDate(d.receivedOn)}</td>
                  <td className="dossier__date">{d.dueOn ? viDate(d.dueOn) : '—'}</td>
                  <td><StatusBadge d={d} /></td>
                  <td className="num">{openButton(d)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="list">
          {items.map((d) => (
            <li key={d.id} className="card order dossier__card">
              <div className="order__head">
                <strong className="dossier__code">{d.code}</strong>
                <StatusBadge d={d} />
              </div>
              <p className="dossier__procedure">{d.procedureName}</p>
              <p className="muted">
                Nhận {viDate(d.receivedOn)}{d.dueOn ? ` · Hẹn trả ${viDate(d.dueOn)}` : ''}{d.applicantName ? ` · ${d.applicantName}` : ''}
              </p>
              <div className="actions">{openButton(d)}</div>
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void more()}>
          Xem hồ sơ cũ hơn
        </button>
      )}
    </div>
  );
}
