'use client';
import type { AppConfig, TemplateView } from '@saas/schema';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useInShell, useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { api } from '../../../lib/client';
import { FLASH_KEY } from '../../../lib/session-keys';
import { useTemplateText } from '../../templates/components/useTemplateText';
import { Gallery } from '../../templates/components/Gallery';
import { SWITCH_PATH } from '../../templates/lib/templates';
import { Preview } from './Preview';
import { useBlockData } from './useBlockData';

interface Draft {
  revision: number;
  config: AppConfig;
  templateId: string | null;
}

/**
 * Đổi mẫu cho cửa hàng đang có (S169), nằm trong Kho mẫu (`/kho-mau?doi=1`): chọn mẫu → xem thử bằng hàng của shop → dùng.
 * Chưa bấm "Dùng giao diện này" thì chưa ghi gì. Danh sách mẫu dùng chung với Kho mẫu.
 */
export function SwitchTemplate({ templates }: { templates: TemplateView[] }) {
  return useInShell() ? <Switch templates={templates} /> : <SignInFirst />;
}

/** Hết phiên mà mở lại link Đổi mẫu (S395): đăng nhập rồi quay lại đúng trang này. */
function SignInFirst() {
  const common = useTranslations('common');
  useEffect(() => window.location.replace(`/login?tiep=${encodeURIComponent(SWITCH_PATH)}`), []);
  return <p>{common('loading')}</p>;
}

function Switch({ templates }: { templates: TemplateView[] }) {
  const { shop, isManager } = useShop();
  const t = useTranslations('builder.switch');
  const common = useTranslations('common');
  const templateText = useTemplateText();
  const nameOf = (template: TemplateView) => templateText(template).name;
  const router = useRouter();
  const base = `/api/proxy/manage/apps/${shop.appId}`;
  const m = shop.id;
  const data = useBlockData(m);
  const [draft, setDraft] = useState<Draft>();
  const [picked, setPicked] = useState<TemplateView>();
  const [next, setNext] = useState<AppConfig>();
  const [showing, setShowing] = useState<'next' | 'current'>('next');
  const [importSample, setImportSample] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [loadError, setLoadError] = useState<unknown>();
  const heading = useRef<HTMLHeadingElement>(null);

  const loadDraft = useCallback(() => {
    setLoadError(undefined);
    api<Draft>(`${base}/draft`, { merchantId: m }).then(setDraft, setLoadError);
  }, [base, m]);
  useEffect(loadDraft, [loadDraft]);

  const loadPreview = (template: TemplateView) => {
    setPicked(template);
    setNext(undefined);
    setShowing('next');
    setError(undefined);
    setLoadError(undefined);
    api<{ config: AppConfig }>(`${base}/draft/template/${template.slug}`, { merchantId: m }).then((r) => setNext(r.config), setLoadError);
  };

  // Sang bước khác thì về đầu trang và đọc lại tiêu đề.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [picked]);

  async function use(picked: TemplateView) {
    if (!draft) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`${base}/draft/template`, { method: 'POST', merchantId: m, json: { revision: draft.revision, templateSlug: picked.slug, ...(importSample ? { importSample: true } : {}) } });
      sessionStorage.setItem(FLASH_KEY, t(importSample ? 'doneImported' : 'done', { name: nameOf(picked) }));
      router.push('/builder');
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  if (!isManager) return <div className="alert">{t('managerOnly')}</div>;
  if (loadError !== undefined && !picked) return <LoadError error={loadError} onRetry={loadDraft} />;
  if (!draft) return <p className="muted" role="status">{common('loading')}</p>;

  if (picked) {
    return (
      <div className="switcher">
        <div className="switcher__head stack">
          <button type="button" className="btn btn--link switcher__back" disabled={busy} onClick={() => (setPicked(undefined), setLoadError(undefined))}>
            {t('another')}
          </button>
          <h1 ref={heading} tabIndex={-1}>
            {t('tryTitle', { name: nameOf(picked) })}
          </h1>
          {loadError !== undefined && <LoadError error={loadError} onRetry={() => loadPreview(picked)} />}
        </div>
        {!loadError && (
          <div className="switcher__view">
            <div className="view-switch" role="group" aria-label={t('compare')}>
              <button type="button" aria-pressed={showing === 'next'} onClick={() => setShowing('next')}>
                {t('next')}
              </button>
              <button type="button" aria-pressed={showing === 'current'} onClick={() => setShowing('current')}>
                {t('current')}
              </button>
            </div>
            {next ? (
              <Preview key={showing} config={showing === 'next' ? next : draft.config} data={data} shopName={shop.name} title={null} />
            ) : (
              <p className="muted" role="status">
                {t('building')}
              </p>
            )}
          </div>
        )}
        {!loadError && (
          <div className="card switcher__facts">
            <div>
              <strong>{t('changes')}</strong>
              <p className="muted">{t('changesText')}</p>
            </div>
            <div>
              <strong>{t('keeps')}</strong>
              <p className="muted">{t('keepsText')}</p>
            </div>
            <label className="switcher__import">
              <input type="checkbox" checked={importSample} disabled={busy} onChange={(e) => setImportSample(e.target.checked)} />
              <span>
                <strong>{t('import')}</strong>
                <small className="muted">
                  {t('importText')}
                </small>
              </span>
            </label>
            <p className="muted">{t('help')}</p>
            <ErrorBox error={error} />
            <button type="button" className="btn" disabled={busy || !next} onClick={() => use(picked)}>
              {t(busy ? 'using' : 'use')}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <div>
        <button type="button" className="btn btn--link switcher__back" onClick={() => router.push('/builder')}>
          {t('back')}
        </button>
        <h1 ref={heading} tabIndex={-1}>
          {t('title')}
        </h1>
        <p className="g-lead">{t('lead')}</p>
      </div>
      <Gallery templates={templates} pick={(template) => ({ label: t('try'), onPick: () => loadPreview(template), current: template.slug === draft.templateId })} />
    </>
  );
}
