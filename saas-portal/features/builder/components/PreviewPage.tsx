'use client';
import { AboutPage, AccountPage, BranchesPage, CatalogPage, MenuList, NewsPage, PromotionsPage, ServiceList, accountMenu, openVouchers, type BlockData } from '@saas/blocks';
import type { SystemPage } from '@saas/schema';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { canPreview } from '../lib/builder';
import { PAGE_NAMES } from '../lib/page-names';

const nothing = () => undefined;

/** Một trang khác Trang chủ, vẽ bằng đúng component của Mini App. Chỉ để xem: bấm không đi đâu cả. */
export function PreviewPage({ page, data, shopName }: { page: SystemPage; data: BlockData | undefined; shopName: string }) {
  const t = useTranslations('builder.preview');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const d: BlockData = data ?? {};

  return (
    <>
      <div className="rt-pagebar">
        <h1>{PAGE_NAMES[page]}</h1>
      </div>
      {!canPreview(page) ? (
        // Vùng cuộn chiếm hết chỗ trống, để thanh menu luôn nằm dưới đáy.
        <div className="phone__scroll">
          <p className="blk-note blk-page-empty">{t('device')}</p>
        </div>
      ) : page === 'feedback' ? (
        <div className="phone__scroll">
          <p className="blk-note blk-page-empty">{t('feedback')}</p>
        </div>
      ) : page === 'lookup' ? (
        <div className="phone__scroll">
          <p className="blk-note blk-page-empty">{t('lookup')}</p>
        </div>
      ) : page === 'products' ? (
        <CatalogPage data={d} categoryId={categoryId} onCategory={setCategoryId} onOpen={nothing} onAdd={d.contactOnly ? undefined : nothing} />
      ) : (
        <div className="phone__scroll" onClickCapture={(e) => (e.preventDefault(), e.stopPropagation())}>
          {page === 'services' ? (
            <ServiceList services={d.services ?? []} onOpen={nothing} onBook={nothing} />
          ) : page === 'news' ? (
            <NewsPage news={d.news ?? []} onOpen={nothing} />
          ) : page === 'promotions' ? (
            <PromotionsPage promotions={d.promotions ?? []} vouchers={d.vouchers} onNavigate={nothing} />
          ) : page === 'branches' ? (
            <BranchesPage branches={d.branches ?? []} />
          ) : page === 'about' ? (
            <AboutPage name={shopName} profile={d.profile ?? {}}>
              {!!d.branches?.length && <MenuList items={[{ icon: 'pin', label: PAGE_NAMES.branches, count: d.branches.length, onClick: nothing }]} />}
            </AboutPage>
          ) : (
            <AccountPage
              shopName={shopName}
              groups={accountMenu({ news: !!d.news?.length, promotions: !!d.promotions?.length || openVouchers(d.vouchers).length > 0, branches: d.branches?.length ?? 0, orders: 0, cart: 0, contactOnly: d.contactOnly, open: nothing })}
              contactOnly={d.contactOnly}
            />
          )}
        </div>
      )}
    </>
  );
}
