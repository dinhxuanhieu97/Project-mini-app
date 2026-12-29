'use client';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Confetti } from '../../../components/ui/Confetti';
import { useFormat } from '../../../lib/i18n/provider';
import { boughtPlan, type Bought } from '../lib/bought';
import type { PlansView } from '../lib/plans';
import { addonName, formatAmount, planName } from '../lib/usage';
import { Dialog } from './BuyAddon';
import './bought.css';

/** Chúc mừng sau khi tiền về hoặc vừa mua bằng Credit: có gì mới, dùng đến ngày nào. */
export function BoughtDialog({ bought, plans, onClose }: { bought: Bought; plans?: PlansView; onClose: () => void }) {
  const t = useTranslations('entitlements');
  const format = useFormat();
  // Chốt lúc mở: danh sách gói tải lại sau khi mua thì chữ không đổi giữa chừng.
  const [opened] = useState(() => new Date());
  const got = boughtPlan(bought, plans, opened);
  const title = got ? t(got.renewed ? 'bought.renewed' : 'bought.newPlan', { name: planName(got.plan, t) }) : t('bought.addon');
  const perks = got
    ? [
        t('bought.products', { n: got.plan.limits['items.product'] ?? 0 }),
        t('bought.branches', { n: got.plan.limits['items.branch'] ?? 0 }),
        t('bought.storage', { amount: formatAmount({ unit: 'bytes' }, got.plan.limits.storage_bytes ?? 0, format) }),
      ]
    : [];
  return (
    <Dialog title={title} className="bought" onClose={onClose} lead={
      <div className="bought__badge">
        <Confetti />
        <svg viewBox="0 0 72 72" aria-hidden="true">
          <circle className="bought__ring" cx="36" cy="36" r="33" />
          <path className="bought__tick" d="M22 37.5 32 47l19-21" />
        </svg>
      </div>
    }>
      <p className="bought__name">{t(got ? (got.renewed ? 'bought.renewedBody' : 'bought.newBody') : 'bought.addonBody', { name: addonName(bought, t) })}</p>
      <p className="bought__until">
        <span>{t('bought.until')}</span>
        <strong>{format.date(bought.grantedUntil)}</strong>
      </p>
      {perks.length > 0 && <ul className="bought__perks">{perks.map((p) => <li key={p}>{p}</li>)}</ul>}
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>{t('bought.close')}</button>
        <a className="btn btn--ghost" href="/usage">{t('bought.usage')}</a>
      </div>
    </Dialog>
  );
}
