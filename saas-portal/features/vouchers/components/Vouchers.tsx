'use client';
import type { ManageVoucher, Paged, VoucherFilter } from '@saas/schema';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { FeatureOff, useShop } from '../../../components/layout/Shell';
import { FilterTabs } from '../../../components/ui/FilterTabs';
import { Loading } from '../../../components/ui/Loading';
import { Pagination } from '../../../components/ui/Pagination';
import { LoadError, ErrorBox, StatusNotice } from '../../../components/ui/ui';
import { api, FEATURES_CHANGED } from '../../../lib/client';
import { useFormat } from '../../../lib/i18n/provider';
import type { ListState } from '../../../lib/pagination';
import { usePagedList } from '../../../lib/usePagedList';
import { useWide } from '../../../lib/useWide';
import { TABS, emptyVouchers, offerText, termsText } from '../lib/vouchers';
import { StatusBadge, usesText } from './VoucherBits';
import { BASE, VoucherEditor } from './VoucherEditor';

type Page = Paged<ManageVoucher> & { counts: Record<'all' | VoucherFilter, number> };
type Mode = { kind: 'list' } | { kind: 'edit'; voucher?: ManageVoucher };

export function Vouchers() {
  const t = useTranslations('vouchers');
  const format = useFormat();
  const { shop, canEdit, features } = useShop();
  const m = shop.id;
  const wide = useWide();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const [notice, setNotice] = useState<string>();

  const fetchPage = useCallback(
    ({ filter, q, page, size }: ListState<VoucherFilter | ''>) =>
      api<Page>(`${BASE}?${new URLSearchParams({ page: String(page), size: String(size), ...(filter ? { status: filter } : {}), ...(q ? { q } : {}) })}`, { merchantId: m }),
    [m],
  );
  const list = usePagedList({ filters: TABS, fetchPage });
  const { filter, q, data: page, error, reload } = list;
  const items = page?.items ?? [];
  // Đổi tab thì `data` về rỗng trong lúc chờ: giữ số đếm cũ để tab không nhảy bề ngang.
  const [counts, setCounts] = useState<Page['counts']>();
  useEffect(() => {
    if (page) setCounts(page.counts);
  }, [page]);
  useEffect(() => setSearch(q), [q]);

  if (mode.kind === 'edit') {
    return (
      <VoucherEditor
        key={mode.voucher?.id ?? 'new'}
        merchantId={m}
        appId={shop.appId}
        voucher={mode.voucher}
        manager={canEdit}
        onBack={() => {
          setMode({ kind: 'list' });
          list.comeBack();
        }}
        onDone={(kind, v) => {
          if (!features.vouchers) window.dispatchEvent(new Event(FEATURES_CHANGED));
          setMode({ kind: 'list' });
          setNotice(t(`notice.${kind}`, { code: v.code }));
          // Mã mới có thể không thuộc tab đang xem: về Tất cả, trang 1, nơi nó đứng đầu.
          if (kind === 'created') list.change({ filter: '', q: '' });
          else {
            list.comeBack();
            void reload();
          }
        }}
      />
    );
  }

  const create = () => {
    setNotice(undefined);
    setMode({ kind: 'edit' });
  };
  const openButton = (v: ManageVoucher) => {
    const edit = features.vouchers && canEdit && v.status !== 'stopped';
    return (
      <button
        type="button"
        className="btn btn--ghost"
        aria-label={t(edit ? 'list.editNth' : 'list.viewNth', { code: v.code })}
        onClick={(e) => {
          list.leave(e.currentTarget);
          setNotice(undefined);
          setMode({ kind: 'edit', voucher: v });
        }}
      >
        {t(edit ? 'list.edit' : 'list.view')}
      </button>
    );
  };
  const code = (v: ManageVoucher) => (
    <span className="voucher__code">
      <strong>{v.code}</strong>
      {!v.listed && <span className="badge badge--vc-hidden">{t('hidden')}</span>}
    </span>
  );
  const terms = (v: ManageVoucher) => termsText(v, t, format).join(' · ');
  const period = (v: ManageVoucher) => t('list.period', { from: format.dateMinute(v.startsAt), to: format.dateMinute(v.endsAt) });

  return (
    <div className="stack stack--wide voucher-page">
      <div className="head">
        <h1>{t('title')}</h1>
        {features.vouchers && canEdit && (
          <button type="button" className="btn" onClick={create}>
            {t('create')}
          </button>
        )}
      </div>
      <FeatureOff name="vouchers" />
      {features.vouchers && <p className="muted">{t('intro')}</p>}
      <StatusNotice onDismiss={() => setNotice(undefined)}>{notice}</StatusNotice>
      <FilterTabs
        className="list-top"
        ref={list.top}
        label={t('tab.label')}
        tabs={TABS.map((f) => ({ value: f, label: t(`tab.${f || 'all'}`, { n: counts?.[f || 'all'] ?? 0 }) }))}
        value={filter}
        onChange={(f) => list.change({ filter: f })}
      />
      <form
        className="dossier-search"
        role="search"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          list.change({ q: search.trim() });
        }}
      >
        <label htmlFor="vc-search" className="sr-only">
          {t('search.label')}
        </label>
        <input
          id="vc-search"
          type="search"
          value={search}
          placeholder={t('search.placeholder')}
          maxLength={60}
          onChange={(e) => {
            setSearch(e.target.value);
            if (!e.target.value && q) list.change({ q: '' });
          }}
        />
        <button type="submit" className="btn btn--ghost">
          {t('search.button')}
        </button>
      </form>
      {error && !page ? (
        <LoadError error={error} onRetry={() => void reload()} />
      ) : (
        <>
          <ErrorBox error={error} />
          {!page ? (
            <Loading label={t('list.loading')} />
          ) : !items.length ? (
            <div className="card muted">{!features.vouchers && !filter && !q ? t('empty.off') : emptyVouchers(filter, q, t)}</div>
          ) : wide ? (
            <div className="card dossier__table voucher__table" aria-busy={list.stale}>
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">{t('list.code')}</th>
                    <th scope="col">{t('list.offer')}</th>
                    <th scope="col">{t('list.time')}</th>
                    <th scope="col" className="num">{t('list.used')}</th>
                    <th scope="col" className="num">{t('list.saved')}</th>
                    <th scope="col">{t('list.status')}</th>
                    <th scope="col">
                      <span className="sr-only">{t('list.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((v) => (
                    <tr key={v.id} data-row={v.id}>
                      <td>
                        {code(v)}
                        {v.name && <span className="muted voucher__name">{v.name}</span>}
                      </td>
                      <td>
                        {offerText(v, t, format)}
                        <span className="muted voucher__name">{terms(v)}</span>
                      </td>
                      <td className="voucher__time">{period(v)}</td>
                      <td className="num">{usesText(v, t)}</td>
                      <td className="num">{format.vnd(v.saved)}</td>
                      <td>
                        <StatusBadge status={v.status} />
                      </td>
                      <td className="num">{openButton(v)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="list" aria-busy={list.stale}>
              {items.map((v) => (
                <li key={v.id} data-row={v.id} className="card voucher__card">
                  <div className="order__head">
                    {code(v)}
                    <StatusBadge status={v.status} />
                  </div>
                  {v.name && <p>{v.name}</p>}
                  <p>
                    <strong>{offerText(v, t, format)}</strong> · {terms(v)}
                  </p>
                  <p className="muted">{period(v)}</p>
                  <p className="muted">{t('list.usedLine', { uses: usesText(v, t), amount: format.vnd(v.saved) })}</p>
                  <div className="actions">{openButton(v)}</div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {page && <Pagination page={page.page} size={page.size} total={page.total} noun="vouchers" disabled={list.stale} onPage={list.goTo} onSize={(size) => list.change({ size })} />}
    </div>
  );
}
