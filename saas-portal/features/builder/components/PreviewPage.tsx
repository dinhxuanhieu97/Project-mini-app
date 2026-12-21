'use client';
import { AboutPage, AccountPage, BranchesPage, CatalogPage, MenuList, NewsPage, PromotionsPage, ServiceList, accountMenu, type BlockData } from '@saas/blocks';
import type { SystemPage } from '@saas/schema';
import { useState } from 'react';
import { canPreview } from '../lib/builder';
import { PAGE_LABELS } from '../../../lib/forms';

const nothing = () => undefined;

/** Một trang khác Trang chủ, vẽ bằng đúng component của Mini App. Chỉ để xem: bấm không đi đâu cả. */
export function PreviewPage({ page, data, shopName }: { page: SystemPage; data: BlockData | undefined; shopName: string }) {
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const d: BlockData = data ?? {};

  return (
    <>
      <div className="rt-pagebar">
        <h1>{PAGE_LABELS[page]}</h1>
      </div>
      {!canPreview(page) ? (
        // Vùng cuộn chiếm hết chỗ trống, để thanh menu luôn nằm dưới đáy.
        <div className="phone__scroll">
          <p className="blk-note blk-page-empty">Trang này hiện theo đơn hàng của từng khách nên không xem trước được.</p>
        </div>
      ) : page === 'feedback' ? (
        <div className="phone__scroll">
          <p className="blk-note blk-page-empty">Người dân chọn chủ đề, ghi nội dung, thêm ảnh nếu có rồi bấm “Gửi phản ánh”. Bật nhận và sửa chủ đề ở trang Phản ánh.</p>
        </div>
      ) : page === 'lookup' ? (
        <div className="phone__scroll">
          <p className="blk-note blk-page-empty">Người dân nhập mã biên nhận và 4 số cuối điện thoại để xem hồ sơ đã xong chưa, ngày nào đến nhận. Thêm hồ sơ ở trang Hồ sơ.</p>
        </div>
      ) : page === 'products' ? (
        <CatalogPage data={d} categoryId={categoryId} onCategory={setCategoryId} onOpen={nothing} onAdd={nothing} />
      ) : (
        <div className="phone__scroll" onClickCapture={(e) => (e.preventDefault(), e.stopPropagation())}>
          {page === 'services' ? (
            <ServiceList services={d.services ?? []} onOpen={nothing} onBook={nothing} />
          ) : page === 'news' ? (
            <NewsPage news={d.news ?? []} onOpen={nothing} />
          ) : page === 'promotions' ? (
            <PromotionsPage promotions={d.promotions ?? []} onNavigate={nothing} />
          ) : page === 'branches' ? (
            <BranchesPage branches={d.branches ?? []} />
          ) : page === 'about' ? (
            <AboutPage name={shopName} profile={d.profile ?? {}}>
              {!!d.branches?.length && <MenuList items={[{ icon: 'pin', label: PAGE_LABELS.branches, count: d.branches.length, onClick: nothing }]} />}
            </AboutPage>
          ) : (
            <AccountPage
              shopName={shopName}
              groups={accountMenu({ news: !!d.news?.length, promotions: !!d.promotions?.length, branches: d.branches?.length ?? 0, orders: 0, cart: 0, open: nothing })}
            />
          )}
        </div>
      )}
    </>
  );
}
