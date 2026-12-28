'use client';
import { useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api, useData, useSession } from '../../lib/client';
import { useFormat } from '../../lib/i18n/provider';
import { Button, ErrorBox, Label } from '../../components/ui/Controls';
import { EmptyState, ErrorState, Panel, Skeleton, type Page } from '../../components/ui/List';
import { actionName } from '../team/audit-text';

type Note = { id: string; author: string; body: string; createdAt: string };
type Event = { id: string; action: string; actor: string; reason: string; createdAt: string };

/** Danh sách nhỏ tự tải, tự chia trang: lỗi của thẻ này không làm mất cả trang. */
function Entries<T extends { id: string }>({
  path,
  version,
  empty,
  row,
}: {
  path: string;
  version: number;
  empty: string;
  row: (item: T) => React.ReactNode;
}) {
  const t = useTranslations('customers');
  const [page, go] = useState(1);
  const { data, error, reload } = useData<Page<T>>(path + '?page=' + page, version);
  if (error) return <ErrorState error={error} reload={reload} />;
  if (!data) return <Skeleton />;
  if (!data.items.length) return <EmptyState message={empty} />;
  return (
    <>
      <ul>
        {data.items.map((item) => (
          <li key={item.id} className="border-t border-line px-5 py-3 wrap-anywhere">
            {row(item)}
          </li>
        ))}
      </ul>
      {data.total > data.size && (
        <div className="flex justify-between gap-2 border-t border-line p-3">
          <Button tone="plain" disabled={data.page === 1} onClick={() => go(data.page - 1)}>
            {t('newer')}
          </Button>
          <Button tone="plain" disabled={data.page * data.size >= data.total} onClick={() => go(data.page + 1)}>
            {t('older')}
          </Button>
        </div>
      )}
    </>
  );
}

export function Notes({ user }: { user: string }) {
  const t = useTranslations('customers');
  const { me, done } = useSession();
  const { time } = useFormat();
  const [body, setBody] = useState(''),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(''),
    [version, bump] = useState(0);
  // Cùng một lần lưu (bấm hai lần, thử lại sau lỗi mạng) mang một mã, nên chỉ ra một ghi chú.
  const ref = useRef<{ body: string; id: string } | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text || busy) return;
    if (ref.current?.body !== text) ref.current = { body: text, id: crypto.randomUUID() };
    setBusy(true);
    fail('');
    try {
      await api('users/' + user + '/notes', { body: text, clientRef: ref.current.id });
      ref.current = null;
      setBody('');
      bump((n) => n + 1);
      done(t('noteSaved'));
    } catch (err) {
      fail((err as Error).message);
    }
    setBusy(false);
  }
  return (
    <Panel>
      <h2 className="p-5 pb-3 text-lg font-bold">{t('notes')}</h2>
      {me.permissions.includes('customers.support') && (
        <form onSubmit={save} className="grid gap-2 px-5 pb-4">
          <Label title={t('noteNew')}>
            <textarea
              rows={3}
              maxLength={500}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={t('noteExample')}
            />
          </Label>
          <p className="text-sm text-muted">{t('noteWarning')}</p>
          {error && <ErrorBox>{error}</ErrorBox>}
          <Button type="submit" className="justify-self-end" disabled={busy || !body.trim()}>
            {t(busy ? 'saving' : 'addNote')}
          </Button>
        </form>
      )}
      <Entries<Note>
        key={version}
        path={'users/' + user + '/notes'}
        version={version}
        empty={t('emptyNotes')}
        row={(n) => (
          <>
            <p className="text-sm text-muted">
              {time(n.createdAt)} · {n.author}
            </p>
            <p className="whitespace-pre-wrap">{n.body}</p>
          </>
        )}
      />
    </Panel>
  );
}

export function History({ user, version }: { user: string; version: number }) {
  const t = useTranslations('customers');
  const all = useTranslations();
  const { time } = useFormat();
  return (
    <Panel>
      <h2 className="p-5 pb-3 text-lg font-bold">{t('history')}</h2>
      <Entries<Event>
        key={version}
        path={'users/' + user + '/history'}
        version={version}
        empty={t('emptyHistory')}
        row={(e) => (
          <>
            <p className="text-sm text-muted">
              {time(e.createdAt)} · {e.actor}
            </p>
            <p className="font-medium">{actionName(all, e.action)}</p>
            {e.action !== 'user.note' && <p className="text-muted">{e.reason}</p>}
          </>
        )}
      />
    </Panel>
  );
}
