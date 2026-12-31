'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Button, ErrorBox, Field } from '../../components/ui/Controls';
import { ErrorState, Heading, Panel, Skeleton, StatusBadge } from '../../components/ui/List';
import { api, useData, useSession } from '../../lib/client';
import { useSalesText } from './sales-text';
import {
  addonChanges,
  applySavedSection,
  creditToVnd,
  featureChanges,
  FREE_PLAN_FIELDS,
  FREE_PLAN_MIN,
  freePlanChanges,
  isConflictError,
  isLoweringFreePlan,
  isValidCredit,
  isValidDiscount,
  isValidLimit,
  MAX_LIMIT,
  parseWhole,
  supportChanges,
  toDraft,
  type ChangeEntry,
  type SalesAddonItem,
  type SalesDraft,
  type SalesFeatureItem,
  type SalesFreePlan,
  type SalesSection,
  type SalesSettingsData,
} from './sales-helpers';

type ConfirmState = {
  section: SalesSection;
  changes: ChangeEntry[];
  payload: Record<string, unknown>;
  loweringFree?: boolean;
};

export function SalesSettings() {
  const t = useTranslations('sales');
  const banks = useTranslations('banks');
  const { me } = useSession();
  const { format, featureName, addonName, formatChange } = useSalesText();
  const { data: loaded, error, reload } = useData<SalesSettingsData>('sales-settings');
  const [saved, setSaved] = useState<SalesSettingsData>();
  const [draft, setDraft] = useState<SalesDraft>();
  const [conflict, setConflict] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState>();

  useEffect(() => {
    if (!loaded) return;
    // Khi đã có bản nháp (ví dụ đang gặp xung đột 409), chỉ ghi đè khi người dùng chủ động tải lại.
    setSaved((prev) => {
      if (!prev || prev.version !== loaded.version) {
        setDraft(toDraft(loaded));
        return loaded;
      }
      return prev;
    });
  }, [loaded]);

  const parsedFeatures = useMemo<SalesFeatureItem[]>(
    () =>
      draft
        ? draft.features.map((f) => ({ key: f.key, priceCredit: parseWhole(f.priceCredit), visible: f.visible }))
        : [],
    [draft],
  );
  const parsedDiscount = draft ? parseWhole(draft.discount24) : Number.NaN;
  const parsedAddons = useMemo<SalesAddonItem[]>(
    () =>
      draft
        ? draft.addons.map((a) => ({ key: a.key, priceCredit: parseWhole(a.priceCredit), months: a.months, active: a.active }))
        : [],
    [draft],
  );
  const parsedFreePlan: SalesFreePlan | undefined = draft
    ? {
        products: parseWhole(draft.freePlan.products),
        branches: parseWhole(draft.freePlan.branches),
        storageMb: parseWhole(draft.freePlan.storageMb),
        each: parseWhole(draft.freePlan.each),
      }
    : undefined;

  const supportDiff = saved && draft ? supportChanges(saved.support, draft.support) : [];
  const featuresDiff =
    saved && draft ? featureChanges(saved.discount24, saved.features, parsedDiscount, parsedFeatures) : [];
  const addonsDiff = saved && draft ? addonChanges(saved.addons, parsedAddons) : [];
  const freePlanDiff = saved && parsedFreePlan ? freePlanChanges(saved.freePlan, parsedFreePlan) : [];

  const featuresInvalid =
    !isValidDiscount(parsedDiscount) || parsedFeatures.some((f) => !isValidCredit(f.priceCredit));
  const addonsInvalid = parsedAddons.some((a) => !isValidCredit(a.priceCredit));
  const freePlanInvalid =
    !parsedFreePlan ||
    FREE_PLAN_FIELDS.some((k) => !isValidLimit(k, parsedFreePlan[k]));
  const loweringFree = Boolean(saved && parsedFreePlan && isLoweringFreePlan(saved.freePlan, parsedFreePlan));

  async function forceReload() {
    setConflict(false);
    setConfirm(undefined);
    try {
      const fresh = await api<SalesSettingsData>('sales-settings');
      setSaved(fresh);
      setDraft(toDraft(fresh));
    } catch {
      reload();
    }
  }

  function renderVnd(raw: string) {
    const n = parseWhole(raw);
    if (!isValidCredit(n)) return <span className="text-sm text-danger">{t('invalidPrice')}</span>;
    return <span className="text-sm font-medium text-muted tabular-nums">{format.vnd(creditToVnd(n))}</span>;
  }

  return (
    <>
      <Heading title={t('title')} detail={t('intro')} />

      {!me.twoFactorEnabled && (
        <p className="text-warning">
          {t('needOtp')} <Link href="/account" className="font-semibold underline">{banks('setup')}</Link>
        </p>
      )}

      {conflict && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-warning/30 bg-warning-soft p-4 text-warning">
          <p className="font-medium">{t('conflict.message')}</p>
          <Button tone="plain" onClick={forceReload}>
            {t('conflict.reload')}
          </Button>
        </div>
      )}

      {error && !saved ? (
        <ErrorState error={error} reload={reload} />
      ) : !saved || !draft ? (
        <Skeleton />
      ) : (
        <div className="grid min-w-0 gap-5">
          {/* Khối 1: Liên hệ hỗ trợ */}
          <Panel title={t('support.title')} detail={t('support.detail')}>
            <div className="mt-4 grid min-w-0 gap-4">
              <div className="grid min-w-0 gap-4 md:grid-cols-3">
                <Field
                  label={t('support.hotline')}
                  type="tel"
                  maxLength={40}
                  value={draft.support.hotline}
                  placeholder={t('support.hotlineHint')}
                  onChange={(e) => setDraft({ ...draft, support: { ...draft.support, hotline: e.target.value } })}
                />
                <Field
                  label={t('support.zalo')}
                  maxLength={200}
                  value={draft.support.zalo}
                  placeholder={t('support.zaloHint')}
                  onChange={(e) => setDraft({ ...draft, support: { ...draft.support, zalo: e.target.value } })}
                />
                <Field
                  label={t('support.email')}
                  type="email"
                  maxLength={200}
                  value={draft.support.email}
                  placeholder={t('support.emailHint')}
                  onChange={(e) => setDraft({ ...draft, support: { ...draft.support, email: e.target.value } })}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-sm text-muted">{t('support.hint')}</p>
                <Button
                  disabled={!me.twoFactorEnabled || !supportDiff.length}
                  onClick={() =>
                    setConfirm({
                      section: 'support',
                      changes: supportDiff,
                      payload: {
                        hotline: draft.support.hotline.trim(),
                        zalo: draft.support.zalo.trim(),
                        email: draft.support.email.trim(),
                      },
                    })
                  }
                >
                  {t('saveSection')}
                </Button>
              </div>
            </div>
          </Panel>

          {/* Khối 2: Giá tính năng */}
          <Panel title={t('features.title')} detail={t('features.detail')}>
            <div className="mt-4 grid min-w-0 gap-4">
              <div className="max-w-xs">
                <Field
                  label={t('features.discount24')}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={50}
                  step={1}
                  value={draft.discount24}
                  placeholder={t('features.discountHint')}
                  onChange={(e) => setDraft({ ...draft, discount24: e.target.value })}
                />
                {!isValidDiscount(parsedDiscount) && (
                  <p className="mt-1 text-sm text-danger">{t('features.discountInvalid')}</p>
                )}
              </div>

              <div className="grid min-w-0 gap-3 md:grid-cols-2">
                {draft.features.map((item, idx) => (
                  <div
                    key={item.key}
                    className="grid min-w-0 gap-3 rounded-card border border-line bg-canvas/40 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="font-semibold">{featureName(item.key)}</strong>
                      <StatusBadge tone={item.visible ? 'success' : 'neutral'}>
                        {t(item.visible ? 'features.shownBadge' : 'features.hiddenBadge')}
                      </StatusBadge>
                    </div>
                    <div className="grid min-w-0 gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                      <Field
                        label={t('features.priceLabel')}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={1000000}
                        step={1}
                        value={item.priceCredit}
                        placeholder={t('priceHint')}
                        onChange={(e) => {
                          const next = [...draft.features];
                          next[idx] = { ...item, priceCredit: e.target.value };
                          setDraft({ ...draft, features: next });
                        }}
                      />
                      <div className="flex min-h-11 items-center sm:pb-0.5">{renderVnd(item.priceCredit)}</div>
                    </div>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 select-none">
                      <input
                        type="checkbox"
                        className="size-5 min-h-0 w-5 shrink-0 p-0 accent-primary"
                        checked={item.visible}
                        onChange={(e) => {
                          const next = [...draft.features];
                          next[idx] = { ...item, visible: e.target.checked };
                          setDraft({ ...draft, features: next });
                        }}
                      />
                      <span className="text-sm font-medium">{t('features.visibleToggle')}</span>
                    </label>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-sm text-muted">{t('rateHint')}</p>
                <Button
                  disabled={!me.twoFactorEnabled || !featuresDiff.length || featuresInvalid}
                  onClick={() =>
                    setConfirm({
                      section: 'features',
                      changes: featuresDiff,
                      payload: {
                        discount24: parsedDiscount,
                        items: parsedFeatures.map((f) => ({
                          key: f.key,
                          priceCredit: f.priceCredit,
                          visible: f.visible,
                        })),
                      },
                    })
                  }
                >
                  {t('saveSection')}
                </Button>
              </div>
            </div>
          </Panel>

          {/* Khối 3 & 4 chia 2 cột ở màn rộng để không dư khoảng trắng bên phải */}
          <div className="grid min-w-0 gap-5 xl:grid-cols-2">
            {/* Khối 3: Giá tiện ích */}
            <Panel title={t('addons.title')} detail={t('addons.detail')}>
              <div className="mt-4 grid min-w-0 gap-4">
                <div className="rounded-control bg-primary-soft p-3 text-sm text-primary">
                  {t('staticDeployNote')}
                </div>
                <div className="grid min-w-0 gap-3">
                  {draft.addons.map((item, idx) => (
                    <div
                      key={item.key}
                      className="grid min-w-0 gap-3 rounded-card border border-line bg-canvas/40 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <strong className="font-semibold">{addonName(item.key)}</strong>
                          <span className="ml-2 text-sm text-muted">
                            {t('addons.months', { count: item.months })}
                          </span>
                        </div>
                        <StatusBadge tone={item.active ? 'success' : 'neutral'}>
                          {t(item.active ? 'addons.selling' : 'addons.stopped')}
                        </StatusBadge>
                      </div>
                      <div className="grid min-w-0 gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                        <Field
                          label={t('addons.priceLabel')}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={1000000}
                          step={1}
                          value={item.priceCredit}
                          placeholder={t('priceHint')}
                          onChange={(e) => {
                            const next = [...draft.addons];
                            next[idx] = { ...item, priceCredit: e.target.value };
                            setDraft({ ...draft, addons: next });
                          }}
                        />
                        <div className="flex min-h-11 items-center sm:pb-0.5">{renderVnd(item.priceCredit)}</div>
                      </div>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 select-none">
                        <input
                          type="checkbox"
                          className="size-5 min-h-0 w-5 shrink-0 p-0 accent-primary"
                          checked={item.active}
                          onChange={(e) => {
                            const next = [...draft.addons];
                            next[idx] = { ...item, active: e.target.checked };
                            setDraft({ ...draft, addons: next });
                          }}
                        />
                        <span className="text-sm font-medium">{t('addons.activeToggle')}</span>
                      </label>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <p className="text-sm text-muted">{t('rateHint')}</p>
                  <Button
                    disabled={!me.twoFactorEnabled || !addonsDiff.length || addonsInvalid}
                    onClick={() =>
                      setConfirm({
                        section: 'addons',
                        changes: addonsDiff,
                        payload: {
                          items: parsedAddons.map((a) => ({
                            key: a.key,
                            priceCredit: a.priceCredit,
                            active: a.active,
                          })),
                        },
                      })
                    }
                  >
                    {t('saveSection')}
                  </Button>
                </div>
              </div>
            </Panel>

            {/* Khối 4: Mức gói Miễn phí */}
            <Panel title={t('freePlan.title')} detail={t('freePlan.detail')}>
              <div className="mt-4 grid min-w-0 gap-4">
                <div className="rounded-control bg-primary-soft p-3 text-sm text-primary">
                  {t('staticDeployNote')}
                </div>
                {loweringFree && (
                  <div role="status" className="rounded-control bg-warning-soft p-3 text-sm font-medium text-warning">
                    {t('freePlan.lowerWarning')}
                  </div>
                )}
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  {FREE_PLAN_FIELDS.map((field) => {
                    const invalid = !isValidLimit(field, parseWhole(draft.freePlan[field]));
                    const errorId = `free-plan-${field}-error`;
                    return (
                      <div key={field}>
                        <Field
                          label={t(`freePlan.${field}` as Parameters<typeof t>[0])}
                          type="number"
                          inputMode="numeric"
                          min={FREE_PLAN_MIN[field]}
                          max={MAX_LIMIT}
                          aria-invalid={invalid}
                          aria-describedby={invalid ? errorId : undefined}
                          step={1}
                          value={draft.freePlan[field]}
                          placeholder={t('freePlan.hint')}
                          onChange={(e) =>
                            setDraft({ ...draft, freePlan: { ...draft.freePlan, [field]: e.target.value } })
                          }
                        />
                        {invalid && (
                          <p id={errorId} role="alert" className="mt-1 text-sm text-danger">
                            {t('freePlan.invalid', { min: FREE_PLAN_MIN[field] })}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
                  <Button
                    disabled={!me.twoFactorEnabled || !freePlanDiff.length || freePlanInvalid}
                    onClick={() =>
                      setConfirm({
                        section: 'free-plan',
                        changes: freePlanDiff,
                        loweringFree,
                        payload: {
                          products: parsedFreePlan!.products,
                          branches: parsedFreePlan!.branches,
                          storageMb: parsedFreePlan!.storageMb,
                          each: parsedFreePlan!.each,
                        },
                      })
                    }
                  >
                    {t('saveSection')}
                  </Button>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {confirm && saved && (
        <ConfirmDialog
          level={3}
          title={t('confirm.title')}
          submit={t('confirm.submit')}
          reasonHint={t('confirm.reasonHint')}
          close={() => setConfirm(undefined)}
          save={async (input) => {
            try {
              const updated = await api<SalesSettingsData>(
                `sales-settings/${confirm.section}`,
                {
                  ...confirm.payload,
                  version: saved.version,
                  reason: input.reason,
                  password: input.password,
                  ...(input.otp ? { otp: input.otp } : {}),
                },
                'PUT',
              );
              setSaved(updated);
              setDraft((prev) => (prev ? applySavedSection(prev, updated, confirm.section) : toDraft(updated)));
              setConflict(false);
              return t('saved');
            } catch (err) {
              if (isConflictError(err)) {
                setConflict(true);
                throw new Error(t('conflict.message'));
              }
              throw err;
            }
          }}
        >
          <p className="text-sm text-muted">{t('confirm.intro')}</p>
          {confirm.loweringFree && (
            <ErrorBox>{t('freePlan.lowerWarning')}</ErrorBox>
          )}
          <ul className="grid gap-2 rounded-card border border-line bg-canvas/50 p-3 text-sm">
            {confirm.changes.map((entry, idx) => {
              const line = formatChange(entry);
              return (
                <li key={idx} className="grid gap-0.5 [overflow-wrap:anywhere]">
                  <span className="font-semibold">{line.label}</span>
                  <span className="tabular-nums text-muted">
                    {line.before} → <strong className="text-ink">{line.after}</strong>
                  </span>
                </li>
              );
            })}
          </ul>
        </ConfirmDialog>
      )}
    </>
  );
}
