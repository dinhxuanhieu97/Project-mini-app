'use client';
import '@saas/blocks/src/blocks.css';
import { VoucherTicket, themeVars } from '@saas/blocks';
import type { AppConfig, PublicVoucher } from '@saas/schema';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';

/** Vé vẽ bằng đúng component và màu của Mini App. Chỉ để xem: bấm không đi đâu cả. */
export function VoucherPreview({ voucher, note, merchantId, appId }: { voucher: PublicVoucher; note: 'note' | 'hidden' | 'off'; merchantId: string; appId: string | null }) {
  const t = useTranslations('vouchers.preview');
  const [theme, setTheme] = useState<AppConfig['theme']>();
  useEffect(() => {
    if (!appId) return;
    // Không lấy được màu của cửa hàng thì vẽ bằng màu mặc định.
    api<{ config: AppConfig }>(`/api/proxy/manage/apps/${appId}/draft`, { merchantId }).then((d) => setTheme(d.config.theme), () => undefined);
  }, [appId, merchantId]);
  return (
    <aside className="card voucher-preview" aria-labelledby="vc-preview-title">
      <h2 id="vc-preview-title">{t('title')}</h2>
      <div className="blk-root voucher-preview__ticket" style={theme && themeVars(theme)} ref={(el) => el?.setAttribute('inert', '')}>
        <VoucherTicket voucher={voucher} />
      </div>
      <p className="muted">{t(note)}</p>
    </aside>
  );
}
