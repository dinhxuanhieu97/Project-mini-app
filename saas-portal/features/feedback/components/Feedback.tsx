'use client';
import { DEFAULT_FEEDBACK_TOPICS, type FeedbackSettings, type FeedbackStatus, type FeedbackSummary, type ManageFeedback, type Paged } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { ApiFail, api, FEATURES_CHANGED } from '../../../lib/client';
import { useUnsaved } from '../../../lib/useUnsaved';
import { confirmDiscard } from '../../../lib/dirty';
import type { ListState } from '../../../lib/pagination';
import { usePagedList } from '../../../lib/usePagedList';
import { useWide } from '../../../lib/useWide';
import { FeatureOff, useShop } from '../../../components/layout/Shell';
import { FilterTabs } from '../../../components/ui/FilterTabs';
import { Pagination } from '../../../components/ui/Pagination';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { FEEDBACK_SUMMARY_URL } from '../../alerts/components/NewOrders';
import { feedChanged } from '../../alerts/lib/alerts';
import {
  MAX_TOPICS, REPLY_MAX, STATUS_FILTERS, canHandle, checkSettings, emptyFeedback, feedbackActions, filterLabel, formatPhone, replyError, settingsInput,
} from '../lib/feedback';
import { useFormat } from '../../../lib/i18n/provider';
import { Loading } from '../../../components/ui/Loading';
import { useSettled } from '../../../lib/useSettled';
import { Icon } from '../../../components/ui/IconButton';

interface Page extends Paged<ManageFeedback> {
  /** Số phiếu "Mới" của cả cửa hàng (không chỉ trang đang tải). */
  newCount: number;
}

const BASE = '/api/proxy/manage/feedback';
const REFRESH_MS = 30_000;

/** Ảnh phản ánh không có đường dẫn công khai: đọc qua proxy có phiên đăng nhập rồi hiện từ bộ nhớ. */
function TicketImage({ merchantId, ticketId, imageId, label }: { merchantId: string; ticketId: string; imageId: string; label: string }) {
  const t = useTranslations('feedback');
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
  if (failed) return <span className="feedback__img feedback__img--missing">{t('image.failed')}</span>;
  if (!src) return <span className="feedback__img feedback__img--loading" aria-label={t('image.loading', { label })} />;
  return (
    <a href={src} target="_blank" rel="noreferrer" className="feedback__img">
      <img src={src} alt={label} />
    </a>
  );
}

function Settings({ merchantId, settings, turnOn, onSaved, onClose }: { merchantId: string; settings: FeedbackSettings; turnOn: boolean; onSaved: (s: FeedbackSettings) => void; onClose: () => void }) {
  const t = useTranslations('feedback');
  const common = useTranslations('common');
  const ex = useTranslations('common.example');
  // Mở từ nút "Bật nhận phản ánh" thì ô đã đánh dấu sẵn, chủ chỉ còn bấm Lưu (S346).
  const [enabled, setEnabled] = useState(settings.enabled || turnOn);
  const [topics, setTopics] = useState<string[]>(settings.topics);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const dirty = enabled !== settings.enabled || topics.join('\n') !== settings.topics.join('\n');
  useUnsaved(dirty);
  const problems = checkSettings(topics, t);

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
      <h2>{t('settings.title')}</h2>
      <label className="check">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        <span>{t('settings.enable')}</span>
      </label>
      {enabled && !settings.enabled && <p className="muted">{t('settings.pressSave')}</p>}
      <fieldset className="feedback-settings__topics">
        <legend>{t('settings.topics')}</legend>
        <ol className="feedback-settings__list">
          {topics.map((topic, n) => {
            const rowError = checked ? problems.rows[n] : undefined;
            return (
              <li key={n}>
                <div className="feedback-settings__row">
                  <input
                    aria-label={t('settings.topic', { n: n + 1 })}
                    value={topic}
                    aria-required
                    placeholder={ex('topic')}
                    maxLength={120}
                    aria-invalid={!!rowError}
                    aria-describedby={rowError ? `topic-${n}-error` : undefined}
                    onChange={(e) => setTopics((list) => list.map((x, i) => (i === n ? e.target.value : x)))}
                  />
                  <button type="button" className="btn btn--ghost" disabled={topics.length <= 1} onClick={() => setTopics((list) => list.filter((_, i) => i !== n))}>
                    {t('settings.delete')}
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
            {t('settings.add')}
          </button>
        )}
      </fieldset>
      <p className="muted">
        {t.rich('settings.where', { design: (c) => <Link href="/builder">{c}</Link> })}
      </p>
      <ErrorBox error={error} />
      <div className="actions">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? common('saving') : t('settings.save')}
        </button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={cancel}>
          {common('cancel')}
        </button>
      </div>
    </form>
  );
}

function ReplyForm({ next, saved, busy, error, onSubmit, onCancel }: { next: 'answered' | 'rejected'; saved: string; busy: boolean; error?: string; onSubmit: (text: string) => void; onCancel: () => void }) {
  const t = useTranslations('feedback');
  const common = useTranslations('common');
  const [text, setText] = useState(saved);
  const [local, setLocal] = useState<string>();
  useUnsaved(text !== saved);
  const shown = local ?? error;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = replyError(text, next, t);
    setLocal(problem);
    if (!problem) onSubmit(text.trim());
  };

  return (
    <form className="stack feedback__reply-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="feedback-reply">{t(`reply.${next}.label`)}</label>
        <p className="muted" id="feedback-reply-hint">
          {t(`reply.${next}.hint`)}
        </p>
        <textarea
          id="feedback-reply"
          aria-required
          placeholder={t(`reply.${next}.example`)}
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
          {busy ? common('saving') : t(`reply.${next}.submit`)}
        </button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => confirmDiscard(text !== saved) && onCancel()}>
          {common('cancel')}
        </button>
      </div>
    </form>
  );
}

function Detail({ merchantId, ticket, manager, onBack, onChanged }: { merchantId: string; ticket: ManageFeedback; manager: boolean; onBack: () => void; onChanged: (t: ManageFeedback) => Promise<void> }) {
  const t = useTranslations('feedback');
  const when = useFormat().dateMinute;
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
      const updated = await api<ManageFeedback>(`${BASE}/${ticket.id}`, { method: 'PUT', json: { status: next, ...(reply !== undefined ? { reply } : {}) }, merchantId });
      setEditing(undefined);
      setNotice(t(next === 'in_progress' ? 'done.in_progress' : next === 'answered' ? 'done.answered' : 'done.rejected'));
      await onChanged(updated);
    } catch (e) {
      const issue = e instanceof ApiFail ? e.issues.find((i) => i.path[0] === 'reply') : undefined;
      if (issue) setReplyIssue(issue.message);
      else setError(e);
    } finally {
      setBusy(false);
    }
  }

  const actions = manager ? feedbackActions(ticket.status, t) : [];
  const final = ticket.status === 'answered' || ticket.status === 'rejected';
  return (
    <div className="stack stack--wide">
      <div className="head">
        <button type="button" className="btn btn--ghost" onClick={() => confirmDiscard(!!editing) && onBack()}>
          ‹ {t('detail.back')}
        </button>
      </div>
      <article className="card stack feedback__detail">
        <div className="order__head">
          <h2 ref={heading} tabIndex={-1}>
            {ticket.code}
          </h2>
          <span className={`badge badge--fb-${ticket.status}`}>{t(`status.${ticket.status}`)}</span>
          <span className="muted">{t('detail.sentAt', { time: when(ticket.createdAt) })}</span>
        </div>
        <dl className="feedback__meta">
          <dt>{t('list.topic')}</dt>
          <dd>{ticket.topic}</dd>
          <dt>{t('list.sender')}</dt>
          <dd>
            {ticket.customer.name} · <a href={`tel:${ticket.customer.phone}`}>{formatPhone(ticket.customer.phone)}</a>
          </dd>
        </dl>
        <p className="feedback__text">{ticket.content}</p>
        {ticket.imageIds.length > 0 && (
          <div className="feedback__imgs">
            {ticket.imageIds.map((id, n) => (
              <TicketImage key={id} merchantId={merchantId} ticketId={ticket.id} imageId={id} label={t('image.label', { n: n + 1, code: ticket.code })} />
            ))}
          </div>
        )}
        {final && ticket.reply && !editing && (
          <div className="feedback__reply">
            <strong>{t(ticket.status === 'rejected' ? 'reply.rejected.label' : 'detail.answer')}</strong>
            <p className="feedback__text">{ticket.reply}</p>
            {ticket.repliedAt && <p className="muted">{t('detail.at', { time: when(ticket.repliedAt) })}</p>}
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
          !manager && <p className="muted">{t('detail.managersOnly')}</p>
        )}
      </article>
    </div>
  );
}

export function Feedback() {
  const t = useTranslations('feedback');
  const when = useFormat().dateMinute;
  const { shop, features } = useShop();
  const m = shop.id;
  const manager = canHandle(shop.role);
  const wide = useWide();
  // Giữ phiếu đang mở riêng: đổi trạng thái dưới bộ lọc "Mới" thì phiếu rời danh sách nhưng màn chi tiết vẫn còn.
  const [opened, setOpened] = useState<ManageFeedback>();
  const [settings, setSettings] = useState<FeedbackSettings>();
  const [settingsError, setSettingsError] = useState<unknown>();
  const [editSettings, setEditSettings] = useState<'open' | 'turnOn'>();
  const [saved, setSaved] = useState(false);

  const loadSettings = useCallback(() => {
    setSettingsError(undefined);
    api<FeedbackSettings>(`${BASE}/settings`, { merchantId: m }).then(setSettings, setSettingsError);
  }, [m]);
  useEffect(() => loadSettings(), [loadSettings]);

  const fetchPage = useCallback(
    ({ filter, page, size }: ListState<FeedbackStatus | ''>) =>
      Promise.all([
        api<Paged<ManageFeedback>>(`${BASE}?${new URLSearchParams({ page: String(page), size: String(size), ...(filter ? { status: filter } : {}) })}`, { merchantId: m }),
        api<FeedbackSummary>(`${BASE}/summary`, { merchantId: m }),
      ]).then(([p, s]): Page => ({ ...p, newCount: s.newCount })),
    [m],
  );
  const list = usePagedList({ filters: STATUS_FILTERS, fetchPage, refreshMs: REFRESH_MS });
  const { filter, data: page, error, reload } = list;
  const items = page?.items ?? [];
  const open = opened && (items.find((o) => o.id === opened.id && o.updatedAt >= opened.updatedAt) ?? opened);
  const newCount = page?.newCount ?? 0;
  // Khung nhắc bật nhận phản ánh nằm trên hàng lọc: chờ biết cài đặt rồi mới vẽ, kẻo hàng lọc bị đẩy xuống.
  const shown = useSettled(!!(settings || settingsError) && !!(page || error));

  const changed = async (next: ManageFeedback) => {
    setOpened(next);
    list.setData((p) => p && { ...p, items: p.items.map((o) => (o.id === next.id ? next : o)) });
    if (!features.feedback) window.dispatchEvent(new Event(FEATURES_CHANGED));
    feedChanged(FEEDBACK_SUMMARY_URL);
    await reload();
  };

  if (open) {
    return <Detail merchantId={m} ticket={open} manager={manager} onBack={() => { setOpened(undefined); list.comeBack(); }} onChanged={changed} />;
  }

  const openButton = (item: ManageFeedback) => (
    <button type="button" className="btn btn--ghost" onClick={(e) => { list.leave(e.currentTarget); setOpened(item); }} aria-label={t('list.viewNth', { code: item.code })}>
      {t('list.view')}
    </button>
  );

  return (
    <div className="stack stack--wide feedback-page">
      <div className="head">
        <h1>{t('title')}</h1>
        <div className="actions">
          {features.feedback && manager && settings && !editSettings && (
            <button type="button" className="btn btn--ghost" onClick={() => setEditSettings('open')}>
              {t('list.settings')}
            </button>
          )}
          <button type="button" className="btn btn--ghost btn--icon" onClick={() => void reload()}>
            <Icon icon="reload" />
            {t('list.reload')}
          </button>
        </div>
      </div>
      <FeatureOff name="feedback" />
      {settingsError ? <LoadError error={settingsError} onRetry={loadSettings} /> : null}
      {saved && <StatusNotice onDismiss={() => setSaved(false)}>{t('list.settingsSaved')}</StatusNotice>}
      {features.feedback && editSettings && settings ? (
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
        shown &&
        settings &&
        features.feedback && !settings.enabled && (
          <div className="alert alert--warn">
            {t('list.off')}{' '}
            {manager ? (
              <button type="button" className="btn btn--link" onClick={() => setEditSettings('turnOn')}>
                {t('list.turnOn')}
              </button>
            ) : (
              t('list.askManager')
            )}
          </div>
        )
      )}
      {shown && newCount > 0 && <div className="alert">{t('list.waiting', { n: newCount })}</div>}
      {shown && <FilterTabs
        className="list-top"
        ref={list.top}
        label={t('filter.label')}
        tabs={STATUS_FILTERS.map((f) => ({ value: f, label: filterLabel(f, t) }))}
        value={filter}
        onChange={(f) => list.change({ filter: f })}
      />}
      {error && !page ? (
        <LoadError error={error} onRetry={() => void reload()} />
      ) : (
        <ErrorBox error={error} />
      )}
      {!page || !shown ? (
        !error && <Loading label={t('list.loading')} />
      ) : !items.length ? (
        <div className="card muted">{emptyFeedback(filter, t)}</div>
      ) : wide ? (
        <div className="card feedback__table" aria-busy={list.stale}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t('list.code')}</th>
                <th scope="col">{t('list.topic')}</th>
                <th scope="col">{t('list.sender')}</th>
                <th scope="col">{t('list.time')}</th>
                <th scope="col">{t('list.status')}</th>
                <th scope="col">
                  <span className="sr-only">{t('list.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((o) => (
                <tr key={o.id} data-row={o.id}>
                  <td className="feedback__code">
                    <strong>{o.code}</strong>
                  </td>
                  <td className="feedback__cell">
                    <span className="feedback__topic">{o.topic}</span>
                    <span className="muted feedback__snippet">{o.content}</span>
                  </td>
                  <td className="feedback__cell">{o.customer.name}</td>
                  <td className="feedback__when">{when(o.createdAt)}</td>
                  <td>
                    <span className={`badge badge--fb-${o.status}`}>{t(`status.${o.status}`)}</span>
                  </td>
                  <td className="num">{openButton(o)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="list" aria-busy={list.stale}>
          {items.map((o) => (
            <li key={o.id} data-row={o.id} className="card order feedback__card">
              <div className="order__head">
                <strong>{o.code}</strong>
                <span className={`badge badge--fb-${o.status}`}>{t(`status.${o.status}`)}</span>
              </div>
              <p className="muted">{when(o.createdAt)}</p>
              <p>
                <strong>{o.topic}</strong> · {o.customer.name}
              </p>
              <p className="feedback__snippet">{o.content}</p>
              <div className="actions">{openButton(o)}</div>
            </li>
          ))}
        </ul>
      )}
      {page && (
        <Pagination page={page.page} size={page.size} total={page.total} noun="feedback" disabled={list.stale} onPage={list.goTo} onSize={(size) => list.change({ size })} />
      )}
      {features.feedback && settings && !editSettings && settings.enabled && (
        <p className="muted">
          {t('list.receiving', { n: settings.topics.length, topics: settings.topics.join(', ') })}
          {settings.topics.join('|') === DEFAULT_FEEDBACK_TOPICS.join('|') && manager ? ` ${t('list.ownTopics')}` : ''}
        </p>
      )}
    </div>
  );
}
