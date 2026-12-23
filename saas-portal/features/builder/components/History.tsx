'use client';
import { useTranslations } from 'use-intl';
import type { Release } from '../lib/releases';
import { useFormat } from '../../../lib/i18n/provider';

export function History({ releases, disabled, onRollback }: { releases: Release[]; disabled: boolean; onRollback: (version: number) => void }) {
  const t = useTranslations('builder.history');
  const format = useFormat();
  if (!releases.length) return <div className="card muted">{t('empty')}</div>;
  return (
    <>
      <p className="muted">{t('help')}</p>
      <ul className="list">
        {releases.map((r) => (
          <li key={r.version} className="card row">
            <div className="row__body">
              <strong>
                {t('version', { version: r.version })}
                {r.published && ` · ${t('current')}`}
              </strong>
              <small className="muted">{format.dateTime(r.createdAt)}</small>
            </div>
            {!r.published && !disabled && (
              <button type="button" className="btn btn--ghost" onClick={() => onRollback(r.version)}>
                {t('restore', { version: r.version })}
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
