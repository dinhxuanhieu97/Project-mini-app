'use client';
import { DOSSIER_STATUSES, type DossierImportResult, type DossierStatus, type ManageDossier, type Paged } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { ApiFail, api, FEATURES_CHANGED } from '../../../lib/client';
import { confirmDiscard } from '../../../lib/dirty';
import { useFormat } from '../../../lib/i18n/provider';
import type { ListState } from '../../../lib/pagination';
import { usePagedList } from '../../../lib/usePagedList';
import { useUnsaved } from '../../../lib/useUnsaved';
import { useWide } from '../../../lib/useWide';
import { FeatureOff, useShop } from '../../../components/layout/Shell';
import { FilterTabs } from '../../../components/ui/FilterTabs';
import { Pagination } from '../../../components/ui/Pagination';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';
import { canHandle } from '../../feedback/lib/feedback';
import { ignoredText, shownErrors } from '../../content/lib/product-csv';
import { Loading } from '../../../components/ui/Loading';
import {
  FIELD_ORDER, SAMPLE_CSV, STATUS_FILTERS, checkForm, emptyDossiers, emptyForm, filterLabel, formOf, importButton, importSummary, isLate,
  noteKind, noteRequired, sameForm, toInput, type DossierErrors, type DossierField, type DossierForm,
} from '../lib/dossiers';

const BASE = '/api/proxy/manage/dossiers';

function download(text: string, name: string) {
  const url = window.URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.URL.revokeObjectURL(url);
}

function StatusBadge({ d }: { d: Pick<ManageDossier, 'status' | 'dueOn'> }) {
  const t = useTranslations('dossiers');
  return (
    <span className="dossier__badges">
      <span className={`badge badge--dos-${d.status}`}>{t(`status.${d.status}`)}</span>
      {isLate(d) && <span className="badge badge--dos-late">{t('late')}</span>}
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
  const t = useTranslations('dossiers');
  const common = useTranslations('common');
  const ex = useTranslations('common.example');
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
    const found = checkForm(form, t);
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
  const title = dossier ? t('form.title', { code: dossier.code }) : t('form.add');

  return (
    <div className="stack stack--wide">
      <div className="head">
        <button type="button" className="btn btn--ghost" onClick={() => confirmDiscard(dirty) && onBack()}>
          ‹ {t('form.back')}
        </button>
      </div>
      <form className="card stack dossier-form" onSubmit={save} noValidate>
        <div className="order__head">
          <h2 ref={heading} tabIndex={-1}>{title}</h2>
          {dossier && <StatusBadge d={dossier} />}
        </div>
        {!manager && <p className="muted">{t('form.managersOnly')}</p>}
        <fieldset className="dossier-form__body" disabled={!manager || busy}>
          <div className="dossier-form__grid">
            <div className="field">
              <label htmlFor="dos-code"><span>{t('form.code')}</span></label>
              <input {...control('code')} aria-required maxLength={60} autoComplete="off" spellCheck={false} placeholder={t('form.codePlaceholder')} />
              <p className="muted dossier-form__hint" id="dos-code-hint">{t('form.codeHint')}</p>
              {fieldError('code')}
            </div>
            <div className="field">
              <label htmlFor="dos-phoneLast4"><span>{t('form.phone')}</span></label>
              <input {...control('phoneLast4')} aria-required inputMode="numeric" maxLength={4} autoComplete="off" placeholder={t('form.phonePlaceholder')}
                onChange={(e) => set('phoneLast4', e.target.value.replace(/\D/g, '').slice(0, 4))} />
              <p className="muted dossier-form__hint" id="dos-phoneLast4-hint">{t('form.phoneHint')}</p>
              {fieldError('phoneLast4')}
            </div>
          </div>
          <div className="field">
            <label htmlFor="dos-procedureName"><span>{t('form.procedure')}</span></label>
            <input {...control('procedureName')} aria-required maxLength={200} placeholder={t('form.procedurePlaceholder')} />
            {fieldError('procedureName')}
          </div>
          <div className="dossier-form__grid">
            <div className="field">
              <label htmlFor="dos-receivedOn"><span>{t('form.received')}</span></label>
              <input {...control('receivedOn')} aria-required type="date" />
              {fieldError('receivedOn')}
            </div>
            <div className="field">
              <label htmlFor="dos-dueOn"><span>{t('form.due')}</span></label>
              <input {...control('dueOn')} type="date" min={form.receivedOn || undefined} />
              {fieldError('dueOn')}
            </div>
          </div>
          <fieldset className="dossier-form__status" aria-describedby={errors.status ? 'dos-status-error' : undefined}>
            <legend>{t('form.status')}</legend>
            <div className="dossier-form__choices">
              {DOSSIER_STATUSES.map((s) => (
                <label key={s} className="dossier-choice">
                  <input type="radio" name="status" value={s} checked={form.status === s} onChange={() => set('status', s)} />
                  <span>
                    <strong>{t(`status.${s}`)}</strong>
                    <small>{t(`help.${s}`)}</small>
                  </span>
                </label>
              ))}
            </div>
            {fieldError('status')}
          </fieldset>
          <div className="field">
            <label htmlFor="dos-note"><span>{noteRequired(form.status) ? t(`note.${noteKind(form.status)}`) : t('note.optional', { label: t(`note.${noteKind(form.status)}`) })}</span></label>
            <textarea {...control('note')} aria-required={noteRequired(form.status)} rows={3} maxLength={500}
              placeholder={t(`note.placeholder.${noteKind(form.status)}`)} />
            <p className="muted dossier-form__hint" id="dos-note-hint">{t('note.hint')}</p>
            {fieldError('note')}
          </div>
          <div className="field">
            <label htmlFor="dos-applicantName"><span>{t('form.applicant')}</span></label>
            <input {...control('applicantName')} placeholder={ex('personName')} maxLength={80} autoComplete="off" />
            <p className="muted dossier-form__hint" id="dos-applicantName-hint">{t('form.applicantHint')}</p>
            {fieldError('applicantName')}
          </div>
        </fieldset>
        <ErrorBox error={error} />
        {manager && (
          <div className="actions">
            <button type="submit" className="btn" disabled={busy}>
              {busy ? common('saving') : t(dossier ? 'form.save' : 'form.add')}
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => confirmDiscard(dirty) && onBack()}>
              {common('cancel')}
            </button>
            {dossier && !confirmDelete && (
              <button type="button" className="btn btn--ghost btn--danger-text dossier-form__delete" disabled={busy} onClick={() => setConfirmDelete(true)}>
                {t('form.delete')}
              </button>
            )}
          </div>
        )}
        {dossier && confirmDelete && (
          <div className="alert alert--error stack" role="alertdialog" aria-labelledby="dos-delete-title">
            <strong id="dos-delete-title">{t('form.deleteTitle', { code: dossier.code })}</strong>
            <p>{t('form.deleteBody')}</p>
            <div className="actions">
              <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void remove()}>
                {busy ? t('form.deleting') : t('form.deleteYes')}
              </button>
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setConfirmDelete(false)} autoFocus>
                {t('form.deleteNo')}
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
  const t = useTranslations('dossiers');
  const common = useTranslations('common');
  const content = useTranslations('content');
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
      if (file.size > 400_000) throw new Error(t('import.tooLarge'));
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

  const errs = preview && shownErrors(preview.errors, content);
  const nothing = preview && !preview.errors.length && !preview.created && !preview.updated;
  return (
    <section className="card stack" aria-labelledby="dos-import-title">
      <h2 id="dos-import-title" ref={heading} tabIndex={-1}>{t('import.title')}</h2>
      <p className="muted">
        {t('import.help')}
      </p>
      <div className="actions">
        <label className={`btn btn--ghost${busy ? ' is-disabled' : ''}`}>
          {t('import.choose')}
          <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={pick} disabled={busy} />
        </label>
        <button type="button" className="btn btn--link" onClick={() => download(SAMPLE_CSV, 'ho-so-mau.csv')}>
          {t('import.sample')}
        </button>
        {fileName && <span className="muted dossier-import__file">{fileName}</span>}
      </div>
      <ErrorBox error={error} />
      {busy && !preview && <p role="status">{content('csv.checking')}</p>}
      {preview && errs && (
        <div className="stack" role="status">
          {preview.errors.length > 0 ? (
            <div className="alert alert--error">
              <strong>{content('csv.hasErrors', { n: preview.errors.length })}</strong>
              <ul>
                {errs.shown.map((line, i) => <li key={i}>{line}</li>)}
                {errs.more > 0 && <li>{content('csv.moreErrors', { n: errs.more })}</li>}
              </ul>
            </div>
          ) : (
            <div className="alert">{importSummary(preview, t, content)}</div>
          )}
          {preview.ignoredColumns.length > 0 && <p className="muted">{ignoredText(preview.ignoredColumns, content)}</p>}
        </div>
      )}
      <div className="actions">
        {preview && (
          <button type="button" className="btn" onClick={() => void apply()} disabled={busy || preview.errors.length > 0 || !!nothing}>
            {busy ? content('csv.importing') : importButton(preview, t)}
          </button>
        )}
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={onClose}>
          {common(preview ? 'cancel' : 'close')}
        </button>
      </div>
    </section>
  );
}

type Mode = { kind: 'list' } | { kind: 'new' } | { kind: 'edit'; dossier: ManageDossier } | { kind: 'import' };

export function Dossiers() {
  const t = useTranslations('dossiers');
  const common = useTranslations('common');
  const content = useTranslations('content');
  const { dayMonth } = useFormat();
  const day = (ymd: string) => dayMonth(ymd, true);
  const { shop, features } = useShop();
  const m = shop.id;
  const manager = canHandle(shop.role);
  const wide = useWide();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const [notice, setNotice] = useState<string>();

  const fetchPage = useCallback(
    ({ filter, q, page, size }: ListState<DossierStatus | ''>) =>
      api<Paged<ManageDossier>>(`${BASE}?${new URLSearchParams({ page: String(page), size: String(size), ...(filter ? { status: filter } : {}) , ...(q ? { q } : {}) })}`, { merchantId: m }),
    [m],
  );
  const list = usePagedList({ filters: STATUS_FILTERS, fetchPage });
  const { filter, q, data: page, error, reload } = list;
  const items = page?.items ?? [];
  useEffect(() => setSearch(q), [q]);

  const backToList = (message: string, added = false) => {
    if (!features.dossiers) window.dispatchEvent(new Event(FEATURES_CHANGED));
    setMode({ kind: 'list' });
    setNotice(message);
    // Hồ sơ mới đứng đầu danh sách: về trang 1 để thấy ngay.
    if (added) list.change({});
    else {
      list.comeBack();
      void reload();
    }
  };

  if ((features.dossiers && mode.kind === 'new') || mode.kind === 'edit') {
    return (
      <Editor
        key={mode.kind === 'edit' ? mode.dossier.id : 'new'}
        merchantId={m}
        dossier={mode.kind === 'edit' ? mode.dossier : undefined}
        manager={manager}
        onBack={() => { setMode({ kind: 'list' }); list.comeBack(); }}
        onSaved={(d, created) => backToList(t(created ? 'list.added' : features.dossiers ? 'list.saved' : 'list.savedOff', { code: d.code }), created)}
        onDeleted={(d) => backToList(t('list.deleted', { code: d.code }))}
      />
    );
  }

  const openButton = (d: ManageDossier) => (
    <button type="button" className="btn btn--ghost" onClick={(e) => { list.leave(e.currentTarget); setMode({ kind: 'edit', dossier: d }); }} aria-label={t(manager ? 'list.editNth' : 'list.viewNth', { code: d.code })}>
      {t(manager ? 'list.edit' : 'list.view')}
    </button>
  );
  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    list.change({ q: search.trim() });
  };

  return (
    <div className="stack stack--wide dossier-page">
      <div className="head">
        <h1>{t('title')}</h1>
        {features.dossiers && manager && mode.kind === 'list' && (
          <div className="actions">
            <button type="button" className="btn btn--ghost" onClick={() => { setNotice(undefined); setMode({ kind: 'import' }); }}>
              {t('import.title')}
            </button>
            <button type="button" className="btn" onClick={() => { setNotice(undefined); setMode({ kind: 'new' }); }}>
              {t('form.add')}
            </button>
          </div>
        )}
      </div>
      <FeatureOff name="dossiers" />
      {features.dossiers && <p className="muted">
        {t.rich('list.intro', { design: (c) => <Link href="/builder">{c}</Link> })}
      </p>}
      {notice && <StatusNotice onDismiss={() => setNotice(undefined)}>{notice}</StatusNotice>}
      {features.dossiers && mode.kind === 'import' && (
        <ImportPanel merchantId={m} onClose={() => setMode({ kind: 'list' })} onImported={(r) => backToList(t('import.done', { summary: importSummary(r, t, content).replace(/^./, (c) => c.toLowerCase()) }), true)} />
      )}
      <form className="dossier-search" role="search" onSubmit={submitSearch}>
        <label htmlFor="dos-search" className="sr-only">{t('list.searchLabel')}</label>
        <input id="dos-search" type="search" value={search} placeholder={t('list.searchPlaceholder')} maxLength={80}
          onChange={(e) => {
            setSearch(e.target.value);
            if (!e.target.value && q) list.change({ q: '' });
          }} />
        <button type="submit" className="btn btn--ghost">{t('list.search')}</button>
      </form>
      <FilterTabs
        className="list-top"
        ref={list.top}
        label={t('filter.label')}
        tabs={STATUS_FILTERS.map((f) => ({ value: f, label: filterLabel(f, t) }))}
        value={filter}
        onChange={(f) => list.change({ filter: f })}
      />
      <ErrorBox error={error} />
      {error && !page ? (
        <button type="button" className="btn btn--ghost" onClick={() => void reload()}>{common('retry')}</button>
      ) : !page ? (
        <Loading label={t('list.loading')} />
      ) : !items.length ? (
        <div className="card muted">{!features.dossiers && !filter && !q ? t('list.emptyOff') : emptyDossiers(filter, q, t)}</div>
      ) : wide ? (
        <div className="card dossier__table" aria-busy={list.stale}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t('list.code')}</th>
                <th scope="col">{t('list.procedure')}</th>
                <th scope="col">{t('list.received')}</th>
                <th scope="col">{t('list.due')}</th>
                <th scope="col">{t('list.status')}</th>
                <th scope="col"><span className="sr-only">{t('list.actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((d) => (
                <tr key={d.id} data-row={d.id}>
                  <td className="dossier__code"><strong>{d.code}</strong></td>
                  <td className="dossier__cell">
                    <span className="dossier__procedure">{d.procedureName}</span>
                    {d.applicantName && <span className="muted dossier__applicant">{d.applicantName}</span>}
                  </td>
                  <td className="dossier__date">{day(d.receivedOn)}</td>
                  <td className="dossier__date">{d.dueOn ? day(d.dueOn) : '—'}</td>
                  <td><StatusBadge d={d} /></td>
                  <td className="num">{openButton(d)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="list" aria-busy={list.stale}>
          {items.map((d) => (
            <li key={d.id} data-row={d.id} className="card order dossier__card">
              <div className="order__head">
                <strong className="dossier__code">{d.code}</strong>
                <StatusBadge d={d} />
              </div>
              <p className="dossier__procedure">{d.procedureName}</p>
              <p className="muted">
                {t('list.receivedOn', { date: day(d.receivedOn) })}{d.dueOn ? ` · ${t('list.dueOn', { date: day(d.dueOn) })}` : ''}{d.applicantName ? ` · ${d.applicantName}` : ''}
              </p>
              <div className="actions">{openButton(d)}</div>
            </li>
          ))}
        </ul>
      )}
      {page && (
        <Pagination page={page.page} size={page.size} total={page.total} noun="dossiers" disabled={list.stale} onPage={list.goTo} onSize={(size) => list.change({ size })} />
      )}
    </div>
  );
}
