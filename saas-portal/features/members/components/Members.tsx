'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { FeatureOff, useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { api, FEATURES_CHANGED } from '../../../lib/client';
import { canChangeRole, canRemove, eventText, invitableRoles, type Invite, type Member, type MemberEvent, type Role } from '../lib/members';
import { SelectMenu } from '../../../components/ui/SelectMenu';
import { useFormat } from '../../../lib/i18n/provider';
import { Loading } from '../../../components/ui/Loading';

interface MemberList {
  members: Member[];
  invites: Invite[];
}

/** Thành viên cửa hàng (T5, S14): mời qua email, đổi vai trò, gỡ, hủy lời mời. */
export function Members() {
  const t = useTranslations('members');
  const shell = useTranslations('shell');
  const ex = useTranslations('common.example');
  const dateTime = useFormat().dateTimeShort;
  const roleName = (role: Role) => shell(`role.${role}`);
  const { shop, userId, features } = useShop();
  const [data, setData] = useState<MemberList>();
  const [events, setEvents] = useState<MemberEvent[]>([]);
  const [error, setError] = useState<unknown>();
  const [done, setDone] = useState<string>();
  const [busy, setBusy] = useState(false);
  const roles = features.members === false ? [] : invitableRoles(shop.role);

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
    if (!window.confirm(t('askLeave', { shop: shop.name }))) return;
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
      if (!features.members) window.dispatchEvent(new Event(FEATURES_CHANGED));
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
    }, t('invite.done', { email: json.email }));
  }

  if (shop.role === 'STAFF') {
    return (
      <div className="stack stack--wide">
        <div className="head">
          <h1>{t('title')}</h1>
        </div>
        <div className="alert">{t('staffOnly')}</div>
        <section className="card stack">
          <h2>{t('leave')}</h2>
          <p className="muted">{t('leaveHint', { shop: shop.name })}</p>
          <ErrorBox error={error} />
          <div>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={leave}>
              {t('leave')}
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>{t('title')}</h1>
      </div>
      {done && (
        <StatusNotice>
          {done}
        </StatusNotice>
      )}
      {/* Chưa có dữ liệu mà lỗi là lỗi tải: cho thử lại. */}
      {error !== undefined && !data ? (
        <LoadError
          error={error}
          onRetry={() => {
            setError(undefined);
            void load();
          }}
        />
      ) : (
        <ErrorBox error={error} />
      )}

      <FeatureOff name="members" />
      <div className={roles.length > 0 ? 'page-side' : 'stack'}>
        {roles.length > 0 && (
          <form className="card stack" onSubmit={invite}>
            <h2>{t('invite.title')}</h2>
            <label className="field">
              <span>{t('invite.email')}</span>
              <input name="email" type="email" placeholder={ex('email')} required maxLength={254} autoComplete="off" />
            </label>
            <SelectMenu name="role" label={t('role')} defaultValue="STAFF" options={roles.map((r) => ({ value: r, label: roleName(r), hint: t(`hint.${r}`) }))} />
            <div className="actions">
              <button className="btn" disabled={busy}>
                {t(busy ? 'invite.sending' : 'invite.send')}
              </button>
              <small className="muted">{t('invite.hint')}</small>
            </div>
          </form>
        )}

        {!data ? (
          !error && <Loading count={2} size="l" />
        ) : (
          <div className="stack">
            <section className="card">
              <h2>{t('current.title', { n: data.members.length })}</h2>
              <table className="table table--stack">
                <thead>
                  <tr>
                    <th>{t('title')}</th>
                    <th>{t('role')}</th>
                    <th>{t('current.twoFactor')}</th>
                    <th aria-label={t('current.actions')} />
                  </tr>
                </thead>
                <tbody>
                  {data.members.map((m) => (
                    <tr key={m.userId}>
                      <td>
                        {m.userId === userId ? t('current.you', { name: m.name }) : m.name}
                        <br />
                        <small className="muted">{m.email}</small>
                      </td>
                      <td data-label={t('role')}>
                        {canChangeRole(shop.role, m, data.members) ? (
                          <SelectMenu
                            label={t('current.roleOf', { name: m.name })}
                            hideLabel
                            value={m.role}
                            disabled={busy}
                            options={(['OWNER', 'ADMIN', 'STAFF'] as Role[]).map((r) => ({ value: r, label: roleName(r) }))}
                            onChange={(value) => {
                              const role = value as Role;
                              void run(
                                () => api(`/api/proxy/manage/members/${m.userId}`, { method: 'PUT', json: { role }, merchantId: shop.id }),
                                t('current.roleDone', { name: m.name, role: roleName(role) }),
                              );
                            }}
                          />
                        ) : (
                          roleName(m.role)
                        )}
                      </td>
                      <td data-label={t('current.twoFactor')}>{m.twoFactorEnabled ? <span className="badge badge--done">{t('current.on')}</span> : <span className="badge">{t('current.off')}</span>}</td>
                      <td>
                        {canRemove({ userId, role: shop.role }, m, data.members) && (
                          <button
                            type="button"
                            className="btn btn--ghost"
                            disabled={busy}
                            onClick={() => {
                              const self = m.userId === userId;
                              const ask = self ? t('askLeave', { shop: shop.name }) : t('current.askRemove', { name: m.name });
                              if (!window.confirm(ask)) return;
                              void run(
                                async () => {
                                  await api(`/api/proxy/manage/members/${m.userId}`, { method: 'DELETE', merchantId: shop.id });
                                  if (self) window.location.replace('/');
                                },
                                t('current.removed', { name: m.name }),
                              );
                            }}
                          >
                            {m.userId === userId ? t('leave') : t('current.remove')}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="card">
              <h2>{t('pending.title', { n: data.invites.length })}</h2>
              {data.invites.length === 0 ? (
                <p className="muted">{t('pending.empty')}</p>
              ) : (
                <table className="table table--stack">
                  <thead>
                    <tr>
                      <th>{t('email')}</th>
                      <th>{t('role')}</th>
                      <th>{t('pending.expires')}</th>
                      <th aria-label={t('current.actions')} />
                    </tr>
                  </thead>
                  <tbody>
                    {data.invites.map((i) => (
                      <tr key={i.id}>
                        <td>{i.email}</td>
                        <td data-label={t('role')}>{roleName(i.role)}</td>
                        <td data-label={t('pending.expires')}>{dateTime(i.expiresAt)}</td>
                        <td>
                          {(shop.role === 'OWNER' || i.role === 'STAFF') && (
                            <button
                              type="button"
                              className="btn btn--ghost"
                              disabled={busy}
                              onClick={() =>
                                void run(() => api(`/api/proxy/manage/members/invites/${i.id}`, { method: 'DELETE', merchantId: shop.id }), t('pending.cancelled', { email: i.email }))
                              }
                            >
                              {t('pending.cancel')}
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
                <h2>{t('log.title')}</h2>
                <ul className="list">
                  {events.map((e, n) => (
                    <li key={n}>
                      <small className="muted">{dateTime(e.createdAt)}</small> {eventText(e, t, shell)}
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
