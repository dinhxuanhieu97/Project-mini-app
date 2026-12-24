'use client';
import '@saas/blocks/src/blocks.css';
import { VoucherTicket, themeVars } from '@saas/blocks';
import type { AppConfig, PublicVoucher } from '@saas/schema';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';

/** Màu của cửa hàng để vé giống bên Mini App. Không lấy được thì vẽ bằng màu mặc định. */
export function useShopTheme(merchantId: string, appId: string | null) {
  const [theme, setTheme] = useState<AppConfig['theme']>();
  useEffect(() => {
    if (!appId) return;
    api<{ config: AppConfig }>(`/api/proxy/manage/apps/${appId}/draft`, { merchantId }).then((d) => setTheme(d.config.theme), () => undefined);
  }, [appId, merchantId]);
  return theme;
}

/** Vé vẽ bằng đúng component và màu của Mini App. Chỉ để xem: bấm không đi đâu cả. */
export function ShopTicket({ voucher, theme, className }: { voucher: PublicVoucher; theme?: AppConfig['theme']; className: string }) {
  return (
    <div className={`blk-root ${className}`} style={theme && themeVars(theme)} ref={(el) => el?.setAttribute('inert', '')}>
      <VoucherTicket voucher={voucher} />
    </div>
  );
}

export function VoucherPreview({ voucher, note, theme }: { voucher: PublicVoucher; note: 'note' | 'hidden' | 'off'; theme?: AppConfig['theme'] }) {
  const t = useTranslations('vouchers.preview');
  return (
    <aside className="card voucher-preview" aria-labelledby="vc-preview-title">
      <h2 id="vc-preview-title">{t('title')}</h2>
      <ShopTicket voucher={voucher} theme={theme} className="voucher-preview__ticket" />
      <p className="muted">{t(note)}</p>
    </aside>
  );
}
