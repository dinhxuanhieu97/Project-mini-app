'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../lib/i18n/provider';
import type { Me, menu } from '../../lib/rules';
import { Button } from '../ui/Controls';
import { Icon } from '../ui/Icon';
import { LocalePicker } from '../ui/LocaleSwitch';
import { AccountMenu } from './AccountMenu';

type Item = (typeof menu)[number];

function Clock() {
  const { now } = useFormat();
  const [text, set] = useState('');
  useEffect(() => {
    const tick = () => set(now(new Date()));
    tick();
    const timer = setInterval(tick, 10000);
    return () => clearInterval(timer);
  }, [now]);
  // Khoảng trắng giữ chỗ để đầu trang không nhảy khi giờ hiện ra.
  return <p className="hidden truncate text-xs text-muted tabular-nums sm:block">{text || '\u00a0'}</p>;
}

/**
 * Thanh đầu trang, cùng bố cục với `.topbar` của Portal nhưng không có khung (chủ dự án chọn, S537).
 * Vẫn dính khi cuộn nên phải tô đúng màu nền trang: trong suốt thì nội dung cuộn qua lộ dưới chữ.
 */
export function Topbar({
  me,
  group,
  label,
  open,
  menu,
  logout,
}: {
  me: Pick<Me, 'name' | 'email'>;
  /** Bỏ trống khi trang không thuộc nhóm nào trong menu. */
  group?: Item['group'] | 'shell.admin';
  label: Item['label'] | 'shell.access' | 'shell.profile';
  open: boolean;
  menu: () => void;
  logout: () => void;
}) {
  const t = useTranslations();
  return (
    <header className="sticky top-0 z-20 -mx-3 -mb-2 flex items-center gap-2 bg-canvas px-3 pt-3 pb-2 sm:gap-3 lg:-mx-4 lg:px-4 lg:pt-7">
      <Button
        tone="plain"
        className="shrink-0 lg:hidden"
        aria-label={t('shell.open')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={menu}
      >
        <Icon name="menu" />
      </Button>
      <div className="min-w-0 grow">
        <p className="truncate text-base font-semibold">
          {group && <span className="hidden font-medium text-muted sm:inline">{t(group)} › </span>}
          {t(label)}
        </p>
        <Clock />
      </div>
      <LocalePicker />
      <AccountMenu me={me} logout={logout} />
    </header>
  );
}

export function Foot({ role }: { role: Me['role'] }) {
  const t = useTranslations();
  return (
    <footer className="mt-auto border-t border-line pt-4 text-xs text-muted">
      {t('common.title')} · {t(`common.${role}`)} · {t('shell.timezone')}
    </footer>
  );
}
