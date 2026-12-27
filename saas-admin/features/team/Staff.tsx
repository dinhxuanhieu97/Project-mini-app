'use client';
import { useState } from 'react';
import { api, useData, useSession } from '../../lib/client';
import { type Me, roles, time } from '../../lib/rules';
import { Button, Field } from '../../components/ui/Controls';
import { Icon } from '../../components/ui/Icon';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { type Page, Filters, Heading, Panel, StatusBadge, Table, useFilters, ErrorState, Skeleton } from '../../components/ui/List';
import { Settings } from '../auth/Login';
type Member = Pick<Me, 'id' | 'name' | 'email' | 'role' | 'twoFactorEnabled'> & { createdAt: string };
type Security = { require2fa: boolean; without2fa: number };
export function Staff() {
  const { me } = useSession();
  const { page } = useFilters();
  const staff = useData<Page<Member>>('staff?page=' + page);
  const security = useData<Security>('security');
  const policy = security.data;
  const [action, open] = useState<'add' | 'policy' | Member>();
  const [q, search] = useState('');
  const close = () => open(undefined);
  const reload = () => {
    staff.reload();
    security.reload();
  };
  const items = staff.data?.items.filter((m) => (m.name + ' ' + m.email).toLowerCase().includes(q.toLowerCase().trim()));
  return (
    <>
      <Heading title="Đội ngũ" detail="Quản lý người có quyền truy cập trang quản trị nền tảng.">
        <Button onClick={() => open('add')}>
          <Icon name="plus" />
          Thêm quản trị viên
        </Button>
      </Heading>
      <Panel>
        {policy ? (
          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <h2 className="mb-1 text-base font-bold">Bắt buộc xác thực 2 lớp</h2>
              <p className="text-muted">
                {me.twoFactorEnabled ? (
                  policy.require2fa ? (
                    'Mọi người phải có mã 2 lớp khi đăng nhập.'
                  ) : (
                    policy.without2fa + ' người chưa bật 2 lớp.'
                  )
                ) : (
                  <>
                    Bật 2 lớp cho tài khoản của bạn trước. Mở <Settings />.
                  </>
                )}
              </p>
            </div>
            <button
              role="switch"
              aria-label="Bắt buộc xác thực 2 lớp"
              aria-checked={policy.require2fa}
              disabled={!me.twoFactorEnabled}
              className="flex min-h-11 items-center gap-3 font-semibold"
              onClick={() => open('policy')}
            >
              {policy.require2fa ? 'Đang bật' : 'Đang tắt'}
              <span className={'flex w-12 rounded-full p-1 ' + (policy.require2fa ? 'justify-end bg-primary' : 'bg-muted')}>
                <span className="size-5 rounded-full bg-surface" />
              </span>
            </button>
          </div>
        ) : security.error ? (
          <ErrorState error={security.error} reload={security.reload} />
        ) : (
          <Skeleton />
        )}
      </Panel>
      <Panel>
        <Filters search={search} placeholder="Tìm trong trang này">
          <strong>Thành viên {staff.data && '(' + staff.data.total + ')'}</strong>
        </Filters>
        <Table<Member>
          {...staff}
          data={items && staff.data ? { ...staff.data, items } : undefined}
          empty={q ? 'Không có thành viên phù hợp trong trang này.' : 'Chưa có thành viên.'}
          cols={[
            {
              label: 'Thành viên',
              cell: (m) => (
                <>
                  <strong>{m.name || 'Chưa đặt tên'}</strong>
                  <div className="text-muted">{m.email}</div>
                </>
              ),
            },
            { label: 'Vai trò', cell: (m) => roles[m.role] },
            {
              label: 'Xác thực',
              cell: (m) => (
                <StatusBadge tone={m.twoFactorEnabled ? 'success' : 'warning'}>
                  {m.twoFactorEnabled ? 'Đã bật 2 lớp' : 'Chưa bật 2 lớp'}
                </StatusBadge>
              ),
            },
            { label: 'Ngày thêm', cell: (m) => time(m.createdAt) },
            {
              label: 'Thao tác',
              cell: (m) =>
                m.role === 'SUPER' ? (
                  <span className="text-sm text-muted">Chỉ gỡ được bằng lệnh trên máy chủ.</span>
                ) : (
                  <Button tone="plain" className="text-danger" onClick={() => open(m)}>
                    Gỡ
                  </Button>
                ),
            },
          ]}
        />
      </Panel>
      {action === 'add' && (
        <ConfirmDialog
          level={3}
          title="Thêm quản trị viên"
          submit="Thêm quản trị viên"
          close={close}
          save={async (input) => {
            await api('staff', input);
            reload();
            return 'Đã thêm ' + input.email + '.';
          }}
        >
          <p>
            Tài khoản Portal đã xác minh email, có mật khẩu{policy?.require2fa ? ' và đã bật 2 lớp' : ''} sẽ được cấp quyền Quản trị
            viên, bao gồm xử lý tiền. Bạn có thể gỡ quyền ở đây.
          </p>
          <Field
            label="Email tài khoản Portal"
            name="email"
            required
            type="email"
            maxLength={254}
            placeholder="Ví dụ: an@example.com"
          />
        </ConfirmDialog>
      )}
      {action === 'policy' && policy && (
        <ConfirmDialog
          level={3}
          title={(policy.require2fa ? 'Tắt' : 'Bật') + ' yêu cầu xác thực 2 lớp?'}
          submit={policy.require2fa ? 'Tắt yêu cầu 2 lớp' : 'Bật yêu cầu 2 lớp'}
          close={close}
          danger={policy.require2fa}
          save={async (input) => {
            await api('security', { ...input, require2fa: !policy.require2fa }, 'PUT');
            reload();
            return policy.require2fa ? 'Đã tắt yêu cầu 2 lớp.' : 'Đã bật yêu cầu 2 lớp.';
          }}
        >
          <p>
            {policy.require2fa
              ? 'Chỉ cần lộ mật khẩu là người lạ vào được trang này. Ai đã bật 2 lớp vẫn phải nhập mã.'
              : policy.without2fa + ' người chưa bật 2 lớp sẽ bị đăng xuất và phải bật ở Portal mới vào lại được.'}{' '}
            Có thể đổi lại bằng công tắc này.
          </p>
        </ConfirmDialog>
      )}
      {typeof action === 'object' && (
        <ConfirmDialog
          level={3}
          title="Gỡ quản trị viên?"
          submit="Gỡ quản trị viên"
          danger
          close={close}
          save={async (input) => {
            await api('staff/' + action.id + '/remove', input);
            reload();
            return 'Đã gỡ ' + action.email + '.';
          }}
        >
          <p>
            <strong>{action.email}</strong> sẽ mất quyền quản trị và bị đăng xuất ngay khỏi trang này. Tài khoản Portal vẫn hoạt
            động. Bạn có thể thêm lại người này.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
