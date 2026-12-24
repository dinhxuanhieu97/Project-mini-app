import type { ManageVoucher, VoucherStatus } from '@saas/schema';
import { useTranslations } from 'use-intl';
import type { T } from '../../../lib/i18n/messages';

export function StatusBadge({ status }: { status: VoucherStatus }) {
  const t = useTranslations('vouchers');
  return <span className={`badge badge--vc-${status}`}>{t(`status.${status}`)}</span>;
}

/** "3/100 lượt" hoặc "3 lượt". */
export const usesText = (v: Pick<ManageVoucher, 'used' | 'totalLimit'>, t: T<'vouchers'>) =>
  v.totalLimit === null ? t('list.unlimited', { used: v.used }) : t('list.limited', { used: v.used, limit: v.totalLimit });
