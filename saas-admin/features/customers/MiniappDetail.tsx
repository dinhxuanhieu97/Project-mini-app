'use client';
import { useParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api, RequestError, useData, useSession } from '../../lib/client';
import { useFormat } from '../../lib/i18n/provider';
import { Button, ErrorBox, Label } from '../../components/ui/Controls';
import { EmptyState, ErrorState, Heading, Panel, Skeleton, StatusBadge } from '../../components/ui/List';
import { Back } from './shared';
import { type Miniapp, supportStates, SupportStatus } from './Miniapps';

const checks = ['phone', 'address', 'items', 'sample', 'tabs', 'price', 'oa'] as const;
type Detail = Miniapp & {
  phone: string | null;
  owner: { name: string; email: string } | null;
  checks: Record<(typeof checks)[number], boolean>;
  version: string;
  note: string;
};
const link = 'inline-flex min-h-11 max-w-full items-center font-semibold text-primary hover:underline';

export function MiniappDetail({ runtimeUrl }: { runtimeUrl: string }) {
  const { id } = useParams<{ id: string }>();
  const { me } = useSession();
  const t = useTranslations('miniapps');
  const { data, error, reload } = useData<Detail>('miniapps/' + id);
  return (
    <>
      <Back kind="miniapps" actor={me.id} />
      {error instanceof RequestError && error.code === 'NOT_FOUND' ? <EmptyState message={t('gone')} />
        : error ? <ErrorState error={error} reload={reload} />
        : !data ? <Panel><Skeleton /></Panel>
        : <Review key={id} initial={data} runtimeUrl={runtimeUrl} />}
    </>
  );
}

function Review({ initial, runtimeUrl }: { initial: Detail; runtimeUrl: string }) {
  const t = useTranslations('miniapps');
  const common = useTranslations('common');
  const { me, done } = useSession();
  const { time } = useFormat();
  const [shop, setShop] = useState(initial);
  const [status, choose] = useState(shop.status);
  const [note, edit] = useState(shop.note);
  const [error, fail] = useState<Error>();
  const [previous, compare] = useState<string>();
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [checkedAt, stamp] = useState(() => new Date().toISOString());
  const [checkError, failCheck] = useState<Error>();
  const conflict = error instanceof RequestError && error.code === 'REVISION_CONFLICT';
  const path = 'miniapps/' + shop.id;
  const missing = checks.filter((key) => !shop.checks[key]).length;

  async function submit(refresh: boolean) {
    if (sending.current || (!refresh && (status === 'new' || conflict))) return;
    sending.current = true;
    setBusy(true);
    try {
      const fresh = refresh ? await api<Detail>(path)
        : await api<Detail>(path + '/support', { status, note, version: shop.version }, 'PUT');
      // Đọc lại sau xung đột: giữ cả bản đang gõ để đối chiếu, không tự gửi lại.
      compare(refresh && note !== fresh.note ? note : undefined);
      setShop(fresh);
      stamp(new Date().toISOString());
      choose(fresh.status);
      edit(fresh.note);
      fail(undefined);
      if (!refresh) done(t('saved'));
    } catch (err) {
      fail(err as Error);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  // Chỉ đọc lại kết quả. Trạng thái và ghi chú đang chọn dở được giữ, trừ khi người khác vừa đổi ghi chú.
  async function recheck() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    failCheck(undefined);
    try {
      const fresh = await api<Detail>(path);
      if (status === shop.status) choose(fresh.status);
      if (note === shop.note || fresh.note !== shop.note) {
        if (note !== shop.note && note !== fresh.note) compare(note);
        edit(fresh.note);
      }
      setShop(fresh);
      stamp(new Date().toISOString());
      fail(undefined);
      done(t('rechecked'));
    } catch (err) {
      failCheck(err as Error);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Heading title={shop.name} detail={t('last', { time: time(shop.publishedAt) })}>
        <a className={link} target="_blank" rel="noopener noreferrer"
          href={runtimeUrl.replace(/\/+$/, '') + '/?merchantId=' + encodeURIComponent(shop.id)}>
          {t('web')} ↗
        </a>
      </Heading>
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
        <Panel title={t('checks')} detail={missing ? t('missing', { n: missing }) : t('complete')}>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-muted">{t('checkedAt', { time: time(checkedAt) })}</span>
            <Button tone="plain" disabled={busy} onClick={recheck}>{t('recheck')}</Button>
          </div>
          {checkError && <ErrorBox>{checkError.message}</ErrorBox>}
          <ul className="mt-3 divide-y divide-line">
            {checks.map((key) => (
              <li key={key} className="flex items-start justify-between gap-3 py-3">
                <div>
                  <strong>{t(`check.${key}`)}</strong>
                  {!shop.checks[key] && <p className="mt-1 text-muted">{t(`fix.${key}`)}</p>}
                </div>
                <StatusBadge tone={shop.checks[key] ? 'success' : 'warning'}>{t(shop.checks[key] ? 'pass' : 'fail')}</StatusBadge>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="grid min-w-0 gap-5">
          <Panel title={t('contact')}>
            <p className="mt-3 font-semibold">{shop.owner?.name ?? t('noOwner')}</p>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {shop.phone && <a className={link} href={'tel:' + shop.phone}>{shop.phone}</a>}
              {shop.owner && <a className={link} href={'mailto:' + shop.owner.email}>{shop.owner.email}</a>}
            </div>
          </Panel>
          <Panel title={t('support')}>
            <div className="my-3 flex flex-wrap items-center gap-3">
              <SupportStatus status={shop.status} />
              {shop.assignee && <span>{t('assigned', { name: shop.assignee })}</span>}
            </div>
            {me.permissions.includes('customers.support') ? (
              <form className="grid gap-4" method="post" onSubmit={(e) => { e.preventDefault(); void submit(false); }}>
                <fieldset disabled={busy}>
                  <legend className="mb-2 font-medium">{common('status')}</legend>
                  <div className="flex flex-wrap gap-2">
                    {supportStates.map((key) => (
                      <Button key={key} aria-pressed={key === status} tone={key === status ? 'soft' : 'plain'}
                        onClick={() => choose(key)}>{t(key)}</Button>
                    ))}
                  </div>
                  <p className="mt-2 text-muted">{t(status === 'new' ? 'choose' : status === 'helping' ? 'take' : 'internal')}</p>
                </fieldset>
                {previous !== undefined && (
                  <div className="rounded-control bg-canvas p-3">
                    <strong>{t('unsaved')}</strong>
                    <p className="whitespace-pre-wrap">{previous || '—'}</p>
                  </div>
                )}
                <Label title={common('note')}>
                  <textarea rows={4} maxLength={2000} value={note} disabled={busy} placeholder={t('example')}
                    onChange={(e) => edit(e.target.value)} aria-describedby="note-help" />
                </Label>
                <p className="text-sm text-muted" id="note-help">{t('warning')} · {note.length}/2000</p>
                {error && <ErrorBox>{error.message}</ErrorBox>}
                {conflict ? (
                  <Button disabled={busy} onClick={() => submit(true)}>{busy ? common('loading') : t('reload')}</Button>
                ) : (
                  <Button type="submit" disabled={busy || status === 'new'} className="justify-self-end">
                    {busy ? common('save') : t('save')}
                  </Button>
                )}
              </form>
            ) : <p className="whitespace-pre-wrap">{shop.note || '—'}</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}
