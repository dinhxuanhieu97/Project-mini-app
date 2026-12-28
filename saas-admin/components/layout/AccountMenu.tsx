'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'use-intl';
import type { Me } from '../../lib/rules';
import { Icon } from '../ui/Icon';
import { MenuButton, menuItem } from '../ui/MenuButton';

type Who = Pick<Me, 'name' | 'email'>;
const nameOf = (me: Who) => me.name.trim() || me.email;

function Avatar({ name, className }: { name: string; className: string }) {
  return (
    <span
      aria-hidden="true"
      className={'grid shrink-0 place-items-center bg-primary-soft font-semibold text-primary ' + className}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** Nội dung menu tài khoản, dùng chung cho thanh đầu trang và thanh bên như `AccountMenuBody` của Portal. */
function Body({ me, close, logout }: { me: Who; close: () => void; logout: () => void }) {
  const t = useTranslations();
  const here = usePathname() === '/account';
  const name = nameOf(me);
  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-2 pt-1 pb-3">
        <Avatar name={name} className="size-10 rounded-full" />
        <div className="min-w-0">
          <strong>{name}</strong>
          {name !== me.email && <div className="text-xs text-muted">{me.email}</div>}
        </div>
      </div>
      <Link
        href="/account"
        prefetch={false}
        role="menuitem"
        aria-current={here ? 'page' : undefined}
        className={menuItem}
        onClick={close}
      >
        <Icon name="user" />
        {t('shell.profile')}
      </Link>
      <button
        type="button"
        role="menuitem"
        className={menuItem + ' text-danger'}
        onClick={() => {
          close();
          logout();
        }}
      >
        <Icon name="logout" />
        {t('common.logout')}
      </button>
    </>
  );
}

/** Ảnh chữ cái ở góc phải thanh đầu trang. */
export function AccountMenu({ me, logout }: { me: Who; logout: () => void }) {
  const t = useTranslations();
  return (
    <MenuButton
      label={t('shell.account')}
      title={t('shell.account')}
      place="top-full right-0 mt-2 w-68"
      className="grid size-11 place-items-center rounded-full hover:bg-primary-soft aria-expanded:bg-primary-soft"
      face={<Avatar name={nameOf(me)} className="size-10 rounded-full" />}
    >
      {(close) => <Body me={me} close={close} logout={logout} />}
    </MenuButton>
  );
}

/** Hàng tài khoản ở chân thanh bên, cùng bố cục `.side-account` của Portal: menu mở lên trên, thu gọn thì mở sang phải. */
export function AccountRow({
  me,
  compact,
  leave,
  logout,
}: {
  me: Pick<Me, 'name' | 'email' | 'role'>;
  compact: boolean;
  /** Đóng ngăn menu trên điện thoại khi chọn một mục. */
  leave: () => void;
  logout: () => void;
}) {
  const t = useTranslations();
  const name = nameOf(me);
  return (
    <MenuButton
      label={t('shell.accountOf', { name })}
      title={t('shell.account')}
      place={compact ? 'bottom-0 left-full ml-5 w-68' : 'inset-x-0 bottom-full mb-1'}
      className={
        'flex min-h-14 w-full items-center gap-3 rounded-control text-left hover:bg-canvas aria-expanded:bg-canvas ' +
        (compact ? 'justify-center' : 'px-2.5 py-2')
      }
      face={
        <>
          <Avatar name={name} className="size-9 rounded-control" />
          {!compact && (
            <>
              <span className="min-w-0 grow">
                <strong title={name} className="block truncate font-semibold">
                  {name}
                </strong>
                <span className="block text-xs text-muted">{t(`common.${me.role}`)}</span>
              </span>
              <span className="text-muted">
                <Icon name="up" />
              </span>
            </>
          )}
        </>
      }
    >
      {(close) => (
        <Body
          me={me}
          close={() => {
            close();
            leave();
          }}
          logout={logout}
        />
      )}
    </MenuButton>
  );
}
