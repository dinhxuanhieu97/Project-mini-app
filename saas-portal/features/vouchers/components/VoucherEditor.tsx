'use client';
import { FeatureOff, useShop } from '../../../components/layout/Shell';
import { VOUCHER_TYPES, type ManageVoucher } from '@saas/schema';
import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { useTranslations } from 'use-intl';
import { Segmented } from '../../../components/ui/Segmented';
import { ErrorBox } from '../../../components/ui/ui';
import { ApiFail, api } from '../../../lib/client';
import { confirmDiscard } from '../../../lib/dirty';
import { useFormat } from '../../../lib/i18n/provider';
import { useUnsaved } from '../../../lib/useUnsaved';
import { tidyMoney } from '../../profile/lib/shipping';
import { ADVANCED, FIELD_ORDER, OPEN_WHEN_USED, bigDiscount, emptyForm, formOf, offerText, previewVoucher, readForm, sameForm, suggestCode, summaryText, type VoucherErrors, type VoucherField, type VoucherForm } from '../lib/vouchers';
import { StatusBadge, usesText } from './VoucherBits';
import { VoucherPreview, useShopTheme } from './VoucherPreview';
import { VoucherStylePicker } from './VoucherStylePicker';

export const BASE = '/api/proxy/manage/vouchers';

interface Props {
  merchantId: string;
  appId: string | null;
  voucher?: ManageVoucher;
  onDone: (kind: 'created' | 'saved' | 'stopped', v: ManageVoucher) => void;
  onBack: () => void;
}

/** Tạo, sửa hoặc xem một mã: biểu mẫu bên trái, vé như khách thấy bên phải. */
export function VoucherEditor({ merchantId, appId, voucher, onDone, onBack }: Props) {
  const t = useTranslations('vouchers');
  const common = useTranslations('common');
  const format = useFormat();
  const theme = useShopTheme(merchantId, appId);
  const [initial] = useState<VoucherForm>(() => (voucher ? formOf(voucher, format) : emptyForm()));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<VoucherErrors>({});
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<'big' | 'stop'>();
  const [advanced, setAdvanced] = useState(!!voucher?.locked);
  const heading = useRef<HTMLHeadingElement>(null);
  const stopped = voucher?.status === 'stopped';
  const over = !!voucher && ['used_up', 'ended', 'stopped'].includes(voucher.status);
  const { canEdit, isManager, features } = useShop();
  const editable = canEdit && !stopped && features.vouchers;
  const canStop = isManager && !!voucher && !stopped;
  const dirty = editable && !sameForm(form, initial);
  useUnsaved(dirty);
  useEffect(() => heading.current?.focus(), []);

  const read = readForm(form, t, format, voucher);
  const big = bigDiscount(read.body);
  const summary = summaryText(read, t, format);
  const closed = (field: VoucherField) => !editable || busy || (!!voucher?.locked && !OPEN_WHEN_USED.includes(field));

  function set(patch: Partial<VoucherForm>) {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch) && !('type' in patch))));
    setAsk(undefined);
    setError(undefined);
  }

  function showErrors(found: VoucherErrors) {
    setErrors(found);
    const first = FIELD_ORDER.find((f) => found[f]);
    if (ADVANCED.some((f) => found[f])) setAdvanced(true);
    if (first) requestAnimationFrame(() => document.getElementById(`vc-${first}`)?.focus());
  }

  async function save(sure: boolean) {
    if (!editable || busy) return;
    setError(undefined);
    if (Object.keys(read.errors).length) return showErrors(read.errors);
    // Mức giảm không đổi so với mã đang lưu thì đã hỏi rồi, không hỏi lại.
    const unchanged = voucher && (['type', 'value', 'maxDiscount', 'minSubtotal'] as const).every((k) => read.body[k] === voucher[k]);
    if (big && !sure && !unchanged) return setAsk('big');
    setBusy(true);
    try {
      const saved = await api<ManageVoucher>(voucher ? `${BASE}/${voucher.id}` : BASE, { method: voucher ? 'PUT' : 'POST', json: read.body, merchantId });
      onDone(voucher ? 'saved' : 'created', saved);
    } catch (err) {
      const found: VoucherErrors = {};
      if (err instanceof ApiFail)
        for (const i of err.issues) {
          const at = { startsAt: 'startDate', endsAt: 'endDate' }[String(i.path[0])] ?? i.path[0];
          if (typeof at === 'string' && at in form) found[at as VoucherField] ??= i.message;
        }
      if (Object.keys(found).length) showErrors(found);
      else setError(err);
      setAsk(undefined);
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    if (!canStop || !voucher || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      onDone('stopped', await api<ManageVoucher>(`${BASE}/${voucher.id}/stop`, { method: 'POST', merchantId }));
    } catch (err) {
      setError(err);
      setAsk(undefined);
    } finally {
      setBusy(false);
    }
  }

  const field = (name: Exclude<VoucherField, 'type' | 'hidden' | 'style'>, label: string, input: InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => (
    <div className="field">
      <label htmlFor={`vc-${name}`}>{label}</label>
      <input
        {...input}
        id={`vc-${name}`}
        name={name}
        value={form[name]}
        disabled={closed(name)}
        autoComplete="off"
        aria-invalid={!!errors[name]}
        aria-describedby={errors[name] || hint ? `vc-${name}-hint` : undefined}
        onChange={(e) => set({ [name]: e.target.value })}
      />
      {(errors[name] || hint) && (
        <small id={`vc-${name}-hint`} className={errors[name] ? 'field-error' : 'muted'}>
          {errors[name] ?? hint}
        </small>
      )}
    </div>
  );
  const money = (name: 'value' | 'maxDiscount' | 'minSubtotal' | 'totalLimit', placeholder: string): InputHTMLAttributes<HTMLInputElement> => ({
    inputMode: 'numeric',
    maxLength: 16,
    placeholder,
    onBlur: () => setForm((f) => ({ ...f, [name]: tidyMoney(f[name], format) })),
  });
  const example = (n: number) => t('form.example', { value: format.number(n) });

  return (
    <div className="stack stack--wide">
      <div className="head">
        <button type="button" className="btn btn--ghost" onClick={() => confirmDiscard(dirty) && onBack()}>
          ‹ {t('form.back')}
        </button>
      </div>
      <div className="voucher-edit">
        <form
          className="card stack voucher-form"
          noValidate
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void save(false);
          }}
        >
          <div className="order__head">
            <h2 ref={heading} tabIndex={-1}>
              {voucher ? t('form.edit', { code: voucher.code }) : t('form.new')}
            </h2>
            {voucher && <StatusBadge status={voucher.status} />}
          </div>
          {voucher && voucher.used > 0 && <p className="muted">{t('form.used', { uses: usesText(voucher, t), amount: format.vnd(voucher.saved) })}</p>}
          <FeatureOff name="vouchers" />
          {!isManager ? <p className="muted">{t('form.managersOnly')}</p> : stopped ? <p className="alert">{t('form.stoppedNote')}</p> : voucher?.locked && <p className="alert">{t('form.locked')}</p>}

          <Segmented
            legend={t('form.type')}
            name="type"
            options={VOUCHER_TYPES.map((type) => ({ value: type, label: t(`form.types.${type}`), help: t(`form.typeHelp.${type}`) }))}
            value={form.type}
            disabled={closed('type')}
            onChange={(type) => set({ type, value: '', maxDiscount: '' })}
          />

          <div className="voucher-form__grid">
            {form.type === 'percent' && field('value', t('form.percent'), { 'aria-required': true, inputMode: 'numeric', maxLength: 4, placeholder: example(20) })}
            {form.type === 'percent' && field('maxDiscount', t('form.cap'), money('maxDiscount', example(50_000)), t('form.capHint'))}
            {form.type === 'amount' && field('value', t('form.amount'), { 'aria-required': true, ...money('value', example(50_000)) })}
            {field('minSubtotal', t('form.min'), money('minSubtotal', example(199_000)), t('form.minHint'))}
          </div>

          <div className="voucher-form__grid">
            <div className="voucher-form__code">
              {field('code', t('form.code'), { 'aria-required': true, maxLength: 40, spellCheck: false, autoCapitalize: 'characters', placeholder: t('form.example', { value: 'LAN20' }) }, t('form.codeHint'))}
              {!closed('code') && (
                <button type="button" className="btn btn--ghost" onClick={() => set({ code: suggestCode(form) })}>
                  {t('form.suggest')}
                </button>
              )}
            </div>
            {field('name', t('form.name'), { maxLength: 60, placeholder: t('form.namePlaceholder') })}
          </div>

          <div className="voucher-form__grid voucher-form__grid--time">
            {field('startDate', t('form.startDate'), { 'aria-required': true, type: 'date' })}
            {field('startTime', t('form.startTime'), { 'aria-required': true, type: 'time' })}
            {field('endDate', t('form.endDate'), { 'aria-required': true, type: 'date', min: form.startDate || undefined })}
            {field('endTime', t('form.endTime'), { 'aria-required': true, type: 'time' })}
          </div>

          <VoucherStylePicker value={form.style} voucher={previewVoucher(read)} theme={theme} disabled={closed('style')} onChange={(style) => set({ style })} />

          <details className="more" open={advanced} onToggle={(e) => setAdvanced(e.currentTarget.open)}>
            <summary>{t('form.advanced')}</summary>
            <div className="voucher-form__grid">
              {field('totalLimit', t('form.total'), money('totalLimit', example(100)), t('form.totalHint'))}
              {field('perCustomerLimit', t('form.perCustomer'), { 'aria-required': true, inputMode: 'numeric', maxLength: 2, placeholder: example(1) }, t('form.perCustomerHint'))}
              <div className="field">
                <label className="check voucher-form__check">
                  <input id="vc-hidden" type="checkbox" checked={form.hidden} disabled={closed('hidden')} aria-describedby="vc-hidden-hint" onChange={(e) => set({ hidden: e.target.checked })} />
                  {t('form.hidden')}
                </label>
                <small id="vc-hidden-hint" className="muted">
                  {t('form.hiddenHint')}
                </small>
              </div>
            </div>
          </details>

          <p className="voucher-form__summary" aria-live="polite">
            <span>{t('form.summary')}</span>
            {summary ? <strong>{summary}</strong> : <span className="muted">{t('form.summaryEmpty')}</span>}
            {summary && editable && !form.totalLimit.trim() && <small className="muted">{t('form.noLimit')}</small>}
          </p>
          <ErrorBox error={error} />

          {ask === 'big' && editable && big ? (
            <div className="alert alert--warn stack" role="alertdialog" aria-labelledby="vc-big-title" aria-describedby="vc-big-body">
              <strong id="vc-big-title">{t('confirm.title')}</strong>
              <p id="vc-big-body">{t('confirm.body', { offer: offerText(read.body, t, format), goods: format.vnd(big.goods), pay: format.vnd(big.pay) })}</p>
              <div className="actions">
                <button type="button" className="btn" disabled={busy} onClick={() => void save(true)}>
                  {busy ? common('saving') : t('confirm.yes')}
                </button>
                <button type="button" className="btn btn--ghost" disabled={busy} autoFocus onClick={() => setAsk(undefined)}>
                  {t('confirm.no')}
                </button>
              </div>
            </div>
          ) : ask === 'stop' && canStop && voucher ? (
            <div className="alert alert--error stack" role="alertdialog" aria-labelledby="vc-stop-title" aria-describedby="vc-stop-body">
              <strong id="vc-stop-title">{t('stop.title', { code: voucher.code })}</strong>
              <p id="vc-stop-body">{t('stop.body')}</p>
              <div className="actions">
                <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void stop()}>
                  {busy ? t('stop.busy') : t('stop.yes')}
                </button>
                <button type="button" className="btn btn--ghost" disabled={busy} autoFocus onClick={() => setAsk(undefined)}>
                  {t('stop.no')}
                </button>
              </div>
            </div>
          ) : (
            isManager && !stopped && (
              <div className="actions">
                {editable && <button type="submit" className="btn" disabled={busy}>
                  {busy ? common('saving') : t(voucher ? 'form.save' : 'form.submit')}
                </button>}
                <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => confirmDiscard(dirty) && onBack()}>
                  {common('cancel')}
                </button>
                {canStop && (
                  <button type="button" className="btn btn--ghost btn--danger-text voucher-form__stop" disabled={busy} onClick={() => setAsk('stop')}>
                    {t('form.stop')}
                  </button>
                )}
              </div>
            )
          )}
        </form>
        <VoucherPreview voucher={previewVoucher(read)} note={over ? 'off' : form.hidden ? 'hidden' : 'note'} theme={theme} />
      </div>
    </div>
  );
}
