'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { api, RequestError, useSession } from '../../lib/client';
import { Button, Field } from '../../components/ui/Controls';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { type Shop, type User } from './shared';

const actions = {
  promote: ['staff', 3],
  delete: ['delete', 3],
  lock: ['lock', 2],
  unlock: ['unlock', 1],
  reset: ['reset-2fa', 3],
  revoke: ['revoke-sessions', 1],
  verify: ['resend-verification', 1],
  send: ['send-password-reset', 1],
  suspend: ['suspend', 2],
  resume: ['resume', 1],
  rename: ['rename', 1],
  editEmail: ['request-email', 2],
  resendEmail: ['resend-email', 1],
  cancelEmail: ['cancel-email', 1],
} as const;
type Action = keyof typeof actions;
export type Profile = User & {
  staff: boolean;
  require2fa: boolean;
  providers: ('google' | 'facebook')[];
  hasPassword: boolean;
  pendingEmail: string | null;
  disabledReason: string | null;
  shops: (Pick<Shop, 'id' | 'name' | 'status'> & { role: 'OWNER' | 'ADMIN' | 'STAFF' })[];
};

export function Actions({
  item,
  reload,
  warning,
  pending = false,
}: {
  /** Chỉ hai nút của đề nghị đổi email đang chờ. */
  pending?: boolean;
  item: Profile | Shop;
  reload: () => void;
  warning: (failed: boolean) => void;
}) {
  const t = useTranslations('customers');
  const { me, carry } = useSession();
  const router = useRouter();
  const [hasData, setHasData] = useState(false);
  const [action, open] = useState<Action>();
  const user = 'email' in item ? item : null;
  const staff = user?.staff;
  const canLock = me.permissions.includes('customers.lock');
  const canDelete = me.permissions.includes('customers.delete');
  const canReset = me.permissions.includes('customers.reset_2fa') && user?.twoFactorEnabled && (!staff || me.role === 'SUPER');
  const missing = user && action === 'promote' ? [
    user.disabledAt && t('needUnlock'),
    !user.verified && t('needEmail'),
    !user.hasPassword && t('needPassword'),
    user.require2fa && !user.twoFactorEnabled && t('need2fa'),
  ].filter(Boolean) : [];
  const owners = user?.shops.filter((s) => s.role === 'OWNER' && s.status !== 'deleted') ?? [];
  function button(k: Action, danger = false) {
    return (
      <Button tone={danger ? 'danger' : 'plain'} onClick={() => open(k)}>
        {t(k)}
      </Button>
    );
  }
  return (
    <>
      {pending ? (
        me.permissions.includes('customers.support') && (
          <div className="flex flex-wrap gap-2">
            {button('resendEmail')}
            {button('cancelEmail')}
          </div>
        )
      ) : 'status' in item ? (
        canLock &&
        item.status !== 'deleted' &&
        button(item.status === 'active' ? 'suspend' : 'resume', item.status === 'active')
      ) : (
        <div className="grid gap-5">
          <div>
            <h2 className="mb-3 text-lg font-bold">{t('support')}</h2>
            <div className="grid gap-2 sm:flex sm:flex-wrap">
              {me.permissions.includes('customers.support') && (
                <>
                  {!item.verified && button('verify')}
                  {!staff && button('rename')}
                  {!staff && !item.verified && !item.disabledAt && button('editEmail')}
                  {button('send')}
                  {button('revoke')}
                </>
              )}
              {!staff && me.permissions.includes('staff.manage') && button('promote')}
              {canReset && item.id !== me.id && button('reset')}
            </div>
            {canReset && item.id === me.id && <p className="mt-2 text-muted">{t('self')}</p>}
          </div>
          {(canLock || canDelete) && (
            <div className="border-t border-line pt-4">
              {staff ? (
                <p className="text-muted">{t('protected')}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {canLock && button(item.disabledAt ? 'unlock' : 'lock', !item.disabledAt)}
                  {canDelete && item.id !== me.id && button('delete', true)}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {action && (
        <ConfirmDialog
          key={action}
          title={t(action)}
          disabled={missing.length > 0 || (action === 'delete' && hasData)}
          submit={t(action)}
          instead={action === 'delete' && hasData && canLock && !user?.disabledAt && button('lock', true)}
          level={actions[action][1]}
          close={() => {
            setHasData(false);
            open(undefined);
          }}
          danger={['delete', 'suspend', 'lock', 'reset', 'revoke'].includes(action)}
          reasonHint={t(user ? 'reasonHint' : 'shopReason')}
          save={async (input) => {
            if (action === 'promote' && user) {
              await api('staff', { ...input, email: user.email });
              reload();
              return t('promoted', { email: user.email });
            }
            if (action === 'delete' && user) {
              try {
                await api('users/' + user.id + '/delete', input);
              } catch (error) {
                if (error instanceof RequestError && error.code === 'MEMBER_HAS_DATA') setHasData(true);
                throw error;
              }
              carry();
              router.replace('/users');
              return t('memberDeleted', { email: user.email });
            }
            const result = await api<{ mailSent?: boolean }>(
              (user ? 'users/' : 'shops/') + item.id + '/' + actions[action][0],
              input,
            );
            // Đề nghị đổi email có câu báo lỗi thư riêng (nút Gửi lại), không dùng cảnh báo đổi trạng thái.
            warning(action !== 'editEmail' && result.mailSent === false);
            if (action === 'editEmail' || action === 'resendEmail' || action === 'cancelEmail' || action === 'rename') {
              reload();
              if (action === 'rename') return t('renamed');
              if (action === 'cancelEmail') return t('canceled');
              return t(result.mailSent === false ? 'requestMailError' : action === 'editEmail' ? 'requested' : 'sent');
            }
            if (action === 'revoke' && item.id === me.id) location.replace('/login');
            // Thao tác nào cũng ghi lịch sử hỗ trợ: tải lại trước khi báo xong (S558).
            reload();
            if (action === 'send' || action === 'verify') return t('sent');
            if (action === 'revoke') return t('signedOut');
            return result.mailSent === false ? '' : t('saved');
          }}
        >
          <strong>
            {item.name}
            {user && ' · ' + user.email}
          </strong>
          <p>{t(`${action}Hint`)}</p>
          {missing.length > 0 && (
            <ul className="list-disc rounded-control bg-warning-soft p-4 pl-8 text-warning">
              {missing.map((line) => <li key={String(line)}>{line}</li>)}
            </ul>
          )}
          {action === 'delete' && user && (
            <Field label={t('confirmEmail')} name="email" type="email" required maxLength={254} autoComplete="off" />
          )}
          {action === 'rename' && (
            <Field label={t('newName')} name="name" required pattern=".*\S.*" maxLength={120} defaultValue={item.name} />
          )}
          {action === 'editEmail' && (
            <Field label={t('newEmail')} name="email" type="email" required maxLength={254} autoComplete="off" placeholder={t('newEmailHint')} />
          )}
          {!user && <p className="rounded-control bg-warning-soft p-3 font-medium text-warning">{t('shared')}</p>}
          {action === 'lock' && owners.length > 0 && (
            <div>
              <p className="font-semibold">{t('owns')}</p>
              <ul className="list-disc pl-5">
                {owners.map((s) => (
                  <li key={s.id}>{s.name}</li>
                ))}
              </ul>
            </div>
          )}
          {staff && (action === 'reset' || action === 'revoke') && (
            <p className="rounded-control bg-warning-soft p-3 text-warning">
              {t('staffHint')} {action === 'reset' && user.require2fa && t('requiredHint')}
            </p>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}
