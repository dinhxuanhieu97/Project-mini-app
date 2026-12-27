'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../../lib/i18n/provider';
import { NavIcon } from '../../../components/ui/NavIcon';
import { CountBadge } from '../../../components/ui/CountBadge';
import type { Notices } from './useNotices';

type Permission = NotificationPermission | 'unsupported';

export function NotificationBell({ notices }: { notices: Notices }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [perm, setPerm] = useState<Permission>('unsupported');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const titleId = useId();
  const t = useTranslations('alerts');
  const common = useTranslations('common');
  const { stamp } = useFormat();
  const { items, fresh, seen, failed, loaded, unread: newCount } = notices;

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    setPerm(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const groups = [{ title: t('bell.unread'), items: fresh, unread: true }];
  if (!onlyUnread) groups.push({ title: t('bell.read'), items: seen, unread: false });
  const readAll = () => {
    notices.readAll();
    panel.current?.focus();
  };

  return (
    <div className="bell" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="shell-btn bell__btn"
        aria-label={newCount ? t('bell.labelUnread', { n: newCount }) : t('bell.label')}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        aria-expanded={open}
        onClick={() => {
          if (!open) {
            setOnlyUnread(false);
            notices.reload();
          }
          setOpen(!open);
        }}
      >
        <NavIcon href="/alerts" size={20} />
        <CountBadge count={newCount} className="bell__badge" />
      </button>
      {open && (
        <div ref={panel} id={panelId} className="bell__panel" role="dialog" aria-labelledby={titleId} tabIndex={-1}>
          <div className="bell__head">
            <div>
              <h2 id={titleId} className="bell__title">{t('bell.label')}</h2>
              {(newCount > 0 || loaded) && <p className="bell__sub" role="status">{newCount ? t('bell.count', { n: newCount }) : t('bell.noneUnread')}</p>}
            </div>
            <div className="bell__actions">
              <button type="button" className="bell__pill" disabled={!newCount} onClick={readAll}>{t('bell.readAll')}</button>
              <Link href="/alerts" className="bell__pill bell__pill--on" onClick={() => setOpen(false)}>{t('bell.seeAll')}</Link>
            </div>
          </div>
          <div className="bell__filters" role="group" aria-label={t('bell.filter')}>
            <button type="button" aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>{t('bell.all')}</button>
            <button type="button" aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>
              {t('bell.unread')} <CountBadge count={newCount} className="bell__filter-count" />
            </button>
          </div>
          <div className="bell__body">
            {failed && (
              <div className="bell__load">
                <span role="alert">{t('bell.failed')}</span>
                <button type="button" className="bell__pill" onClick={notices.retry}>{common('retry')}</button>
              </div>
            )}
            {!failed && !loaded && <p className="bell__load" role="status">{t('bell.loading')}</p>}
            {loaded && !failed && items.length === 0 && (
              <div className="bell__empty">
                <span className="bell__empty-icon" aria-hidden="true"><NavIcon href="/alerts" size={24} /></span>
                <p>{t('bell.empty')}</p>
                <small>{t('bell.emptyHint')}</small>
              </div>
            )}
            {onlyUnread && items.length > 0 && newCount === 0 && (
              <p className="bell__empty">{t('bell.allRead')}</p>
            )}
            {groups.filter((group) => group.items.length > 0).map((group) => (
              <div key={group.title} className="bell__group" role="group" aria-label={group.title}>
                <h3 aria-hidden="true">{group.title}</h3>
                <ul className="bell__list">
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        className={`bell__item bell__item--${item.tone}`}
                        data-unread={group.unread || undefined}
                        onClick={(event) => {
                          if (event.defaultPrevented) return;
                          if (group.unread) notices.markRead([item.id]);
                          setOpen(false);
                          if (path === item.href) trigger.current?.focus();
                        }}
                      >
                        <span className="bell__item-icon"><NavIcon href={item.href} size={17} /></span>
                        <span>
                          <b>{item.title}</b>
                          <small>{item.detail}{item.at && <> · <time dateTime={item.at}>{stamp(item.at)}</time></>}</small>
                        </span>
                        {group.unread && <span className="bell__dot" aria-hidden="true" />}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {perm !== 'granted' && (
            <p className="bell__foot">
              {perm === 'default' ? (
                <>{t('bell.notEnabled')} <Link href="/alerts" onClick={() => setOpen(false)}>{t('bell.enable')}</Link></>
              ) : perm === 'denied' ? t('bell.denied') : t('bell.unsupported')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
