'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';
import { api } from '../../../lib/client';
import { EVENT_LABEL, ROLE_HINT, ROLE_LABEL, canChangeRole, canRemove, invitableRoles, type Invite, type Member, type Role } from '../lib/members';
import { SelectMenu } from '../../../components/ui/SelectMenu';

interface MemberList {
  members: Member[];
  invites: Invite[];
}
interface MemberEvent {
  action: string;
  createdAt: string;
  role: Role | null;
  targetEmail: string | null;
  actorName: string | null;
  targetName: string | null;
}

const dateTime = (s: string) => new Date(s).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

/** Thành viên cửa hàng (T5, S14): mời qua email, đổi vai trò, gỡ, hủy lời mời. */
export function Members() {
  const { shop, userId } = useShop();
  const [data, setData] = useState<MemberList>();
  const [events, setEvents] = useState<MemberEvent[]>([]);
  const [error, setError] = useState<unknown>();
  const [done, setDone] = useState<string>();
  const [busy, setBusy] = useState(false);
  const roles = invitableRoles(shop.role);

  const load = useCallback(async () => {
    try {
      const [list, ev] = await Promise.all([
        api<MemberList>('/api/proxy/manage/members', { merchantId: shop.id }),
        api<MemberEvent[]>('/api/proxy/manage/members/events', { merchantId: shop.id }),
      ]);
      setData(list);
      setEvents(ev);
    } catch (e) {
      setError(e);
    }
  }, [shop.id]);
  useEffect(() => {
    // STAFF không xem được danh sách (API trả 403), nên không gọi.
    if (shop.role !== 'STAFF') void load();
  }, [load, shop.role]);

  function leave() {
    if (!window.confirm(`Rời cửa hàng ${shop.name}? Bạn sẽ không vào được cửa hàng này nữa.`)) return;
    setBusy(true);
    setError(undefined);
    api(`/api/proxy/manage/members/${userId}`, { method: 'DELETE', merchantId: shop.id })
      .then(() => window.location.replace('/'))
      .catch((e: unknown) => {
        setError(e);
        setBusy(false);
      });
  }

  async function run(fn: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(undefined);
    setDone(undefined);
    try {
      await fn();
      setDone(message);
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const json = Object.fromEntries(new FormData(form)) as { email: string; role: Role };
    void run(async () => {
      await api('/api/proxy/manage/members/invites', { method: 'POST', json, merchantId: shop.id });
      form.reset();
    }, `Đã gửi lời mời tới ${json.email}. Liên kết dùng được trong 7 ngày.`);
  }

  if (shop.role === 'STAFF') {
    return (
      <div className="stack stack--wide">
        <div className="head">
          <h1>Thành viên</h1>
        </div>
        <div className="alert">Chỉ Chủ cửa hàng và Quản lý xem được danh sách thành viên.</div>
        <section className="card stack">
          <h2>Rời cửa hàng</h2>
          <p className="muted">Bạn sẽ mất quyền vào {shop.name} ngay. Muốn quay lại thì nhờ chủ cửa hàng mời lại.</p>
          <ErrorBox error={error} />
          <div>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={leave}>
              Rời cửa hàng
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>Thành viên</h1>
      </div>
      {done && (
        <StatusNotice>
          {done}
        </StatusNotice>
      )}
      <ErrorBox error={error} />

      <div className={roles.length > 0 ? 'page-side' : 'stack'}>
        {roles.length > 0 && (
          <form className="card stack" onSubmit={invite}>
            <h2>Mời thành viên</h2>
            <label className="field">
              <span>Email người được mời</span>
              <input name="email" type="email" required maxLength={254} autoComplete="off" />
            </label>
            <SelectMenu name="role" label="Vai trò" defaultValue="STAFF" options={roles.map((r) => ({ value: r, label: ROLE_LABEL[r], hint: ROLE_HINT[r] }))} />
            <div className="actions">
              <button className="btn" disabled={busy}>
                {busy ? 'Đang gửi…' : 'Gửi lời mời'}
              </button>
              <small className="muted">Người được mời nhận thư có liên kết; chưa có tài khoản thì đăng ký ngay trong liên kết đó.</small>
            </div>
          </form>
        )}

        {!data ? (
          !error && <p role="status">Đang tải…</p>
        ) : (
          <div className="stack">
            <section className="card">
              <h2>Đang tham gia ({data.members.length})</h2>
              <table className="table">
                <thead>
                  <tr>
                    <th>Thành viên</th>
                    <th>Vai trò</th>
                    <th>Xác thực 2 lớp</th>
                    <th aria-label="Thao tác" />
                  </tr>
                </thead>
                <tbody>
                  {data.members.map((m) => (
                    <tr key={m.userId}>
                      <td>
                        {m.name}
                        {m.userId === userId && ' (bạn)'}
                        <br />
                        <small className="muted">{m.email}</small>
                      </td>
                      <td>
                        {canChangeRole(shop.role, m, data.members) ? (
                          <SelectMenu
                            label={`Vai trò của ${m.name}`}
                            hideLabel
                            value={m.role}
                            disabled={busy}
                            options={(['OWNER', 'ADMIN', 'STAFF'] as Role[]).map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
                            onChange={(value) => {
                              const role = value as Role;
                              void run(
                                () => api(`/api/proxy/manage/members/${m.userId}`, { method: 'PUT', json: { role }, merchantId: shop.id }),
                                `Đã đổi vai trò của ${m.name} thành ${ROLE_LABEL[role]}.`,
                              );
                            }}
                          />
                        ) : (
                          ROLE_LABEL[m.role]
                        )}
                      </td>
                      <td>{m.twoFactorEnabled ? <span className="badge badge--done">Đã bật</span> : <span className="badge">Chưa bật</span>}</td>
                      <td>
                        {canRemove({ userId, role: shop.role }, m, data.members) && (
                          <button
                            type="button"
                            className="btn btn--ghost"
                            disabled={busy}
                            onClick={() => {
                              const self = m.userId === userId;
                              const ask = self ? `Rời cửa hàng ${shop.name}? Bạn sẽ không vào được cửa hàng này nữa.` : `Gỡ ${m.name} khỏi cửa hàng? Người này mất quyền truy cập ngay.`;
                              if (!window.confirm(ask)) return;
                              void run(
                                async () => {
                                  await api(`/api/proxy/manage/members/${m.userId}`, { method: 'DELETE', merchantId: shop.id });
                                  if (self) window.location.replace('/');
                                },
                                `Đã gỡ ${m.name}.`,
                              );
                            }}
                          >
                            {m.userId === userId ? 'Rời cửa hàng' : 'Gỡ'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="card">
              <h2>Lời mời đang chờ ({data.invites.length})</h2>
              {data.invites.length === 0 ? (
                <p className="muted">Chưa có lời mời nào đang chờ.</p>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>Vai trò</th>
                      <th>Hết hạn</th>
                      <th aria-label="Thao tác" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.invites.map((i) => (
                      <tr key={i.id}>
                        <td>{i.email}</td>
                        <td>{ROLE_LABEL[i.role]}</td>
                        <td>{dateTime(i.expiresAt)}</td>
                        <td>
                          {(shop.role === 'OWNER' || i.role === 'STAFF') && (
                            <button
                              type="button"
                              className="btn btn--ghost"
                              disabled={busy}
                              onClick={() =>
                                void run(() => api(`/api/proxy/manage/members/invites/${i.id}`, { method: 'DELETE', merchantId: shop.id }), `Đã hủy lời mời gửi ${i.email}.`)
                              }
                            >
                              Hủy lời mời
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            {events.length > 0 && (
              <section className="card">
                <h2>Nhật ký</h2>
                <ul className="list">
                  {events.map((e, n) => (
                    <li key={n}>
                      <small className="muted">{dateTime(e.createdAt)}</small> {e.actorName ?? 'Ai đó'} {EVENT_LABEL[e.action] ?? e.action}{' '}
                      {e.targetName ?? e.targetEmail ?? ''}
                      {e.role ? ` (${ROLE_LABEL[e.role]})` : ''}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
