'use client';
import { DEFAULT_FEEDBACK_TOPICS, FEEDBACK_STATUS_LABELS, type FeedbackSettings, type FeedbackStatus, type FeedbackSummary, type ManageFeedback } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiFail, api } from '../../../lib/client';
import { useUnsaved } from '../../../lib/useUnsaved';
import { confirmDiscard } from '../../../lib/dirty';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { FEEDBACK_SUMMARY_URL } from '../../alerts/components/NewOrders';
import { feedChanged } from '../../alerts/lib/alerts';
import {
  MAX_TOPICS, REPLY_COPY, REPLY_MAX, STATUS_FILTERS, canHandle, checkSettings, emptyFeedback, feedbackActions, formatPhone, replyError, settingsInput,
} from '../lib/feedback';

interface Page {
  items: ManageFeedback[];
  nextBefore?: string;
  /** Số phiếu "Mới" của cả cửa hàng (không chỉ trang đang tải). */
  newCount: number;
}

const BASE = '/api/proxy/manage/feedback';
const REFRESH_MS = 30_000;
const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const WIDE = '(min-width: 768px)';

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return wide;
}

/** Ảnh phản ánh không có đường dẫn công khai: đọc qua proxy có phiên đăng nhập rồi hiện từ bộ nhớ. */
function TicketImage({ merchantId, ticketId, imageId, label }: { merchantId: string; ticketId: string; imageId: string; label: string }) {
  const [src, setSrc] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url: string | undefined;
    let cancelled = false;
    fetch(`${BASE}/${ticketId}/images/${imageId}`, { headers: { 'x-merchant-id': merchantId } })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        if (cancelled) return;
        url = URL.createObjectURL(b);
        setSrc(url);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [merchantId, ticketId, imageId]);
  if (failed) return <span className="feedback__img feedback__img--missing">Không tải được ảnh</span>;
  if (!src) return <span className="feedback__img feedback__img--loading" aria-label={`Đang tải ${label}`} />;
  return (
    <a href={src} target="_blank" rel="noreferrer" className="feedback__img">
      <img src={src} alt={label} />
    </a>
  );
}

function Settings({ merchantId, settings, turnOn, onSaved, onClose }: { merchantId: string; settings: FeedbackSettings; turnOn: boolean; onSaved: (s: FeedbackSettings) => void; onClose: () => void }) {
  // Mở từ nút "Bật nhận phản ánh" thì ô đã đánh dấu sẵn, chủ chỉ còn bấm Lưu (S346).
  const [enabled, setEnabled] = useState(settings.enabled || turnOn);
  const [topics, setTopics] = useState<string[]>(settings.topics);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const dirty = enabled !== settings.enabled || topics.join('\n') !== settings.topics.join('\n');
  useUnsaved(dirty);
  const problems = checkSettings(enabled, topics);

  async function save(e: FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (problems.list || Object.keys(problems.rows).length) return;
    setBusy(true);
    setError(undefined);
    try {
      onSaved(await api<FeedbackSettings>(`${BASE}/settings`, { method: 'PUT', json: settingsInput(enabled, topics), merchantId }));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const cancel = () => {
    if (confirmDiscard(dirty)) onClose();
  };

  return (
    <form className="card stack feedback-settings" onSubmit={save} noValidate>
      <h2>Cài đặt nhận phản ánh</h2>
      <label className="check">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        <span>Nhận phản ánh từ người dân qua Mini App</span>
      </label>
      {enabled && !settings.enabled && <p className="muted">Bấm “Lưu cài đặt” để bắt đầu nhận phản ánh.</p>}
      <fieldset className="feedback-settings__topics">
        <legend>Chủ đề người dân chọn khi gửi</legend>
        <ol className="feedback-settings__list">
          {topics.map((t, n) => {
            const rowError = checked ? problems.rows[n] : undefined;
            return (
              <li key={n}>
                <div className="feedback-settings__row">
                  <input
                    aria-label={`Chủ đề ${n + 1}`}
                    value={t}
                    maxLength={120}
                    aria-invalid={!!rowError}
                    aria-describedby={rowError ? `topic-${n}-error` : undefined}
                    onChange={(e) => setTopics((list) => list.map((x, i) => (i === n ? e.target.value : x)))}
                  />
                  <button type="button" className="btn btn--ghost" disabled={topics.length <= 1} onClick={() => setTopics((list) => list.filter((_, i) => i !== n))}>
                    Xóa
                  </button>
                </div>
                {rowError && (
                  <p className="field-error" id={`topic-${n}-error`}>
                    {rowError}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
        {checked && problems.list && <p className="field-error">{problems.list}</p>}
        {topics.length < MAX_TOPICS && (
          <button type="button" className="btn btn--ghost" onClick={() => setTopics((list) => [...list, ''])}>
            Thêm chủ đề
          </button>
        )}
      </fieldset>
      <p className="muted">
        Để người dân thấy trang gửi phản ánh, thêm nút hoặc mục menu trỏ tới “Trang Phản ánh” ở <Link href="/builder">Giao diện</Link>.
      </p>
      <ErrorBox error={error} />
      <div className="actions">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu cài đặt'}
        </button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={cancel}>
          Hủy
        </button>
      </div>
    </form>
  );
}

function ReplyForm({ next, saved, busy, error, onSubmit, onCancel }: { next: 'answered' | 'rejected'; saved: string; busy: boolean; error?: string; onSubmit: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(saved);
  const [local, setLocal] = useState<string>();
  const copy = REPLY_COPY[next];
  useUnsaved(text !== saved);
  const shown = local ?? error;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = replyError(text, next);
    setLocal(problem);
    if (!problem) onSubmit(text.trim());
  };

  return (
    <form className="stack feedback__reply-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="feedback-reply">{copy.label}</label>
        <p className="muted" id="feedback-reply-hint">
          {copy.hint}
        </p>
        <textarea
          id="feedback-reply"
          rows={5}
          maxLength={REPLY_MAX}
          value={text}
          autoFocus
          aria-invalid={!!shown}
          aria-describedby={shown ? 'feedback-reply-hint feedback-reply-error' : 'feedback-reply-hint'}
          onChange={(e) => {
            setText(e.target.value);
            setLocal(undefined);
          }}
        />
        <span className="muted feedback__count">
          {text.length}/{REPLY_MAX}
        </span>
        {shown && (
          <p className="field-error" id="feedback-reply-error">
            {shown}
          </p>
        )}
      </div>
      <div className="actions">
        <button type="submit" className={next === 'rejected' ? 'btn btn--danger' : 'btn'} disabled={busy}>
          {busy ? 'Đang lưu…' : copy.submit}
        </button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => confirmDiscard(text !== saved) && onCancel()}>
          Hủy
        </button>
      </div>
    </form>
  );
}

function Detail({ merchantId, ticket, manager, onBack, onChanged }: { merchantId: string; ticket: ManageFeedback; manager: boolean; onBack: () => void; onChanged: (t: ManageFeedback) => Promise<void> }) {
  const [editing, setEditing] = useState<'answered' | 'rejected'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [replyIssue, setReplyIssue] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [ticket.id]);

  async function send(next: FeedbackStatus, reply?: string) {
    setBusy(true);
    setError(undefined);
    setReplyIssue(undefined);
    setNotice(undefined);
    try {
      const t = await api<ManageFeedback>(`${BASE}/${ticket.id}`, { method: 'PUT', json: { status: next, ...(reply !== undefined ? { reply } : {}) }, merchantId });
      setEditing(undefined);
      setNotice(next === 'in_progress' ? 'Đã chuyển sang Đang xử lý.' : next === 'answered' ? 'Đã gửi trả lời. Người dân xem được trong Mini App.' : 'Đã lưu lý do không xử lý.');
      await onChanged(t);
    } catch (e) {
      const issue = e instanceof ApiFail ? e.issues.find((i) => i.path[0] === 'reply') : undefined;
      if (issue) setReplyIssue(issue.message);
      else setError(e);
    } finally {
      setBusy(false);
    }
  }

  const actions = manager ? feedbackActions(ticket.status) : [];
  const final = ticket.status === 'answered' || ticket.status === 'rejected';
  return (
    <div className="stack">
      <div className="head">
        <button type="button" className="btn btn--ghost" onClick={() => confirmDiscard(!!editing) && onBack()}>
          ‹ Quay lại danh sách
        </button>
      </div>
      <article className="card stack feedback__detail">
        <div className="order__head">
          <h2 ref={heading} tabIndex={-1}>
            {ticket.code}
          </h2>
          <span className={`badge badge--fb-${ticket.status}`}>{FEEDBACK_STATUS_LABELS[ticket.status]}</span>
          <span className="muted">Gửi lúc {when(ticket.createdAt)}</span>
        </div>
        <dl className="feedback__meta">
          <dt>Chủ đề</dt>
          <dd>{ticket.topic}</dd>
          <dt>Người gửi</dt>
          <dd>
            {ticket.customer.name} · <a href={`tel:${ticket.customer.phone}`}>{formatPhone(ticket.customer.phone)}</a>
          </dd>
        </dl>
        <p className="feedback__text">{ticket.content}</p>
        {ticket.imageIds.length > 0 && (
          <div className="feedback__imgs">
            {ticket.imageIds.map((id, n) => (
              <TicketImage key={id} merchantId={merchantId} ticketId={ticket.id} imageId={id} label={`Ảnh ${n + 1} của ${ticket.code}`} />
            ))}
          </div>
        )}
        {final && ticket.reply && !editing && (
          <div className="feedback__reply">
            <strong>{ticket.status === 'rejected' ? 'Lý do không xử lý' : 'Câu trả lời'}</strong>
            <p className="feedback__text">{ticket.reply}</p>
            {ticket.repliedAt && <p className="muted">Lúc {when(ticket.repliedAt)}</p>}
          </div>
        )}
        {notice && <StatusNotice onDismiss={() => setNotice(undefined)}>{notice}</StatusNotice>}
        <ErrorBox error={error} />
        {editing ? (
          <ReplyForm
            next={editing}
            saved={ticket.status === editing ? ticket.reply ?? '' : ''}
            busy={busy}
            error={replyIssue}
            onSubmit={(text) => void send(editing, text)}
            onCancel={() => {
              setEditing(undefined);
              setReplyIssue(undefined);
            }}
          />
        ) : actions.length > 0 ? (
          <div className="actions">
            {actions.map((a) => (
              <button
                key={a.label}
                type="button"
                className={a.kind === 'progress' ? 'btn btn--ghost' : a.next === 'rejected' ? 'btn btn--ghost btn--danger-text' : 'btn'}
                disabled={busy}
                onClick={() => (a.kind === 'progress' ? void send(a.next) : setEditing(a.next))}
              >
                {a.label}
              </button>
            ))}
          </div>
        ) : (
          !manager && <p className="muted">Chỉ chủ cửa hàng và quản lý trả lời được phản ánh.</p>
        )}
      </article>
    </div>
  );
}

export function Feedback() {
  const { shop } = useShop();
  const m = shop.id;
  const manager = canHandle(shop.role);
  const wide = useWide();
  const [filter, setFilter] = useState<FeedbackStatus | ''>('');
  const [page, setPage] = useState<Page>();
  const [older, setOlder] = useState<ManageFeedback[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  // Giữ phiếu đang mở riêng: đổi trạng thái dưới bộ lọc "Mới" thì phiếu rời danh sách nhưng màn chi tiết vẫn còn.
  const [opened, setOpened] = useState<ManageFeedback>();
  const [settings, setSettings] = useState<FeedbackSettings>();
  const [settingsError, setSettingsError] = useState<unknown>();
  const [editSettings, setEditSettings] = useState<'open' | 'turnOn'>();
  const [saved, setSaved] = useState(false);
  const latest = useRef(0);

  const loadSettings = useCallback(() => {
    setSettingsError(undefined);
    api<FeedbackSettings>(`${BASE}/settings`, { merchantId: m }).then(setSettings, setSettingsError);
  }, [m]);
  useEffect(() => loadSettings(), [loadSettings]);

  const fetchPage = useCallback(
    (before?: string) => {
      const q = new URLSearchParams({ ...(filter ? { status: filter } : {}), ...(before ? { before } : {}) });
      return Promise.all([
        api<Omit<Page, 'newCount'>>(`${BASE}${q.size ? `?${q}` : ''}`, { merchantId: m }),
        api<FeedbackSummary>(`${BASE}/summary`, { merchantId: m }),
      ]).then(([p, s]): Page => ({ ...p, newCount: s.newCount }));
    },
    [filter, m],
  );

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const p = await fetchPage();
      if (ticket !== latest.current) return;
      setPage(p);
      setError(undefined);
    } catch (e) {
      if (ticket === latest.current) setError(e);
    }
  }, [fetchPage]);

  useEffect(() => {
    setPage(undefined);
    setOlder([]);
    setOlderCursor(undefined);
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const items = [...(page?.items ?? []), ...older.filter((o) => !page?.items.some((p) => p.id === o.id))];
  const cursor = olderCursor === undefined ? page?.nextBefore : olderCursor;
  const open = opened && (items.find((t) => t.id === opened.id && t.updatedAt >= opened.updatedAt) ?? opened);
  const newCount = page?.newCount ?? 0;

  async function more() {
    setBusy(true);
    try {
      const p = await fetchPage(cursor!);
      setOlder((list) => [...list, ...p.items]);
      setOlderCursor(p.nextBefore ?? null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const changed = async (t: ManageFeedback) => {
    setOpened(t);
    setOlder((list) => list.map((o) => (o.id === t.id ? t : o)));
    setPage((p) => p && { ...p, items: p.items.map((o) => (o.id === t.id ? t : o)) });
    feedChanged(FEEDBACK_SUMMARY_URL);
    await load();
  };

  if (open) {
    return <Detail merchantId={m} ticket={open} manager={manager} onBack={() => setOpened(undefined)} onChanged={changed} />;
  }

  const openButton = (t: ManageFeedback) => (
    <button type="button" className="btn btn--ghost" onClick={() => setOpened(t)} aria-label={`Xem phản ánh ${t.code}`}>
      Xem
    </button>
  );

  return (
    <div className="stack feedback-page">
      <div className="head">
        <h1>Phản ánh</h1>
        <div className="actions">
          {manager && settings && !editSettings && (
            <button type="button" className="btn btn--ghost" onClick={() => setEditSettings('open')}>
              Cài đặt
            </button>
          )}
          <button type="button" className="btn btn--ghost" onClick={() => void load()}>
            Tải lại
          </button>
        </div>
      </div>
      {settingsError ? <LoadError error={settingsError} onRetry={loadSettings} /> : null}
      {saved && <StatusNotice onDismiss={() => setSaved(false)}>Đã lưu cài đặt phản ánh.</StatusNotice>}
      {editSettings && settings ? (
        <Settings
          merchantId={m}
          settings={settings}
          turnOn={editSettings === 'turnOn'}
          onClose={() => setEditSettings(undefined)}
          onSaved={(s) => {
            setSettings(s);
            setEditSettings(undefined);
            setSaved(true);
          }}
        />
      ) : (
        settings &&
        !settings.enabled && (
          <div className="alert alert--warn">
            Chưa nhận phản ánh: người dân chưa gửi được.{' '}
            {manager ? (
              <button type="button" className="btn btn--link" onClick={() => setEditSettings('turnOn')}>
                Bật nhận phản ánh
              </button>
            ) : (
              'Nhờ chủ cửa hàng hoặc quản lý bật trong Cài đặt.'
            )}
          </div>
        )
      )}
      {newCount > 0 && <div className="alert">Có {newCount} phản ánh mới chờ xử lý.</div>}
      <div className="tabs" role="group" aria-label="Lọc theo trạng thái">
        {STATUS_FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
            {f.label}
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {!page ? (
        !error && <p>Đang tải phản ánh…</p>
      ) : !items.length ? (
        <div className="card muted">{emptyFeedback(filter)}</div>
      ) : wide ? (
        <div className="card feedback__table">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Mã</th>
                <th scope="col">Chủ đề</th>
                <th scope="col">Người gửi</th>
                <th scope="col">Gửi lúc</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id}>
                  <td className="feedback__code">
                    <strong>{t.code}</strong>
                  </td>
                  <td className="feedback__cell">
                    <span className="feedback__topic">{t.topic}</span>
                    <span className="muted feedback__snippet">{t.content}</span>
                  </td>
                  <td className="feedback__cell">{t.customer.name}</td>
                  <td className="feedback__when">{when(t.createdAt)}</td>
                  <td>
                    <span className={`badge badge--fb-${t.status}`}>{FEEDBACK_STATUS_LABELS[t.status]}</span>
                  </td>
                  <td className="num">{openButton(t)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="list">
          {items.map((t) => (
            <li key={t.id} className="card order feedback__card">
              <div className="order__head">
                <strong>{t.code}</strong>
                <span className={`badge badge--fb-${t.status}`}>{FEEDBACK_STATUS_LABELS[t.status]}</span>
              </div>
              <p className="muted">{when(t.createdAt)}</p>
              <p>
                <strong>{t.topic}</strong> · {t.customer.name}
              </p>
              <p className="feedback__snippet">{t.content}</p>
              <div className="actions">{openButton(t)}</div>
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void more()}>
          Xem phản ánh cũ hơn
        </button>
      )}
      {settings && !editSettings && settings.enabled && (
        <p className="muted">
          Đang nhận phản ánh với {settings.topics.length} chủ đề: {settings.topics.join(', ')}.
          {settings.topics.join('|') === DEFAULT_FEEDBACK_TOPICS.join('|') && manager ? ' Bấm Cài đặt để đặt chủ đề riêng của cơ quan.' : ''}
        </p>
      )}
    </div>
  );
}
