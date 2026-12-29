'use client';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { todayVn } from '../../lib/i18n/format';
import { useFormat } from '../../lib/i18n/provider';
import { StatusBadge } from '../../components/ui/List';
export type Kind = 'users' | 'shops';
export type Role = 'OWNER' | 'ADMIN' | 'STAFF';
export type Shop = {
  id: string;
  name: string;
  status: 'active' | 'suspended' | 'deleted';
  plan: string;
  planKey: string;
  expiresAt: string | null;
  published: boolean;
  createdAt: string;
};
export type User = {
  id: string;
  name: string;
  email: string;
  verified: boolean;
  twoFactorEnabled: boolean;
  disabledAt: string | null;
  lockedUntil: string | null;
  lastSeenAt: string | null;
  plan: string;
  planKey: string;
  createdAt: string;
};

export function UserStatus({ user }: { user: User }) {
  const t = useTranslations('customers');
  const { time } = useFormat();
  return (
    <div className="grid justify-items-start gap-1">
      <StatusBadge tone={user.disabledAt ? 'warning' : user.lockedUntil ? 'neutral' : 'success'}>
        {t(user.disabledAt ? 'locked' : user.lockedUntil ? 'temp' : 'active')}
      </StatusBadge>
      {user.lockedUntil && (
        <span className="text-sm text-muted">
          {user.disabledAt && t('temp')} {t('until', { time: time(user.lockedUntil) })}
        </span>
      )}
    </div>
  );
}
export function ShopStatus({ status }: { status: Shop['status'] }) {
  const t = useTranslations('customers');
  return (
    <StatusBadge tone={status === 'active' ? 'success' : status === 'suspended' ? 'warning' : 'neutral'}>
      {t(status)}
    </StatusBadge>
  );
}
export function Plan({ item }: { item: Pick<Shop, 'plan' | 'planKey'> }) {
  const t = useTranslations('customers');
  return item.planKey === 'free' ? t('free') : item.plan;
}
export function LastSeen({ at }: { at: string | null }) {
  const t = useTranslations('customers');
  const { day } = useFormat();
  if (!at) return t('unknown');
  const ymd = todayVn(new Date(at));
  if (ymd === todayVn()) return t('today');
  return ymd === todayVn(new Date(Date.now() - 86400_000)) ? t('yesterday') : day(ymd);
}
export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

// Chỉ giữ điểm quay về trong vòng đời trang. Không đưa chuỗi tìm kiếm vào history hay bộ nhớ lâu dài.
export const spots: Partial<Record<Kind | 'miniapps', { actor: string; href: string; q: string; id: string }>> = {};
export function Back({ kind, actor }: { kind: Kind | 'miniapps'; actor: string }) {
  const t = useTranslations('customers');
  const miniapps = useTranslations('miniapps');
  const spot = spots[kind];
  return (
    <Link
      className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
      href={spot?.actor === actor ? spot.href : '/' + kind}
    >
      ← {kind === 'miniapps' ? miniapps('back') : t(kind === 'users' ? 'returnUsers' : 'returnShops')}
    </Link>
  );
}
