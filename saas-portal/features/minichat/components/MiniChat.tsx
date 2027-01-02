'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useShop } from '../../../components/layout/Shell';
import { Loading } from '../../../components/ui/Loading';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { loadMiniChat, saveMiniChat } from '../lib/draft';

/** Cùng công tắc và lớp switch đã dùng ở Thông tin cửa hàng. */
export function MiniChatOptions({ enabled, hasOa, canEdit, isManager, busy, onChange }: {
  enabled: boolean; hasOa: boolean; canEdit: boolean; isManager: boolean; busy: boolean; onChange: (on: boolean) => void;
}) {
  const t = useTranslations('profile.miniChat');
  const common = useTranslations('common');
  return (
    <>
      <section className="card" aria-busy={busy}>
        <div className="switch-row">
          <div className="switch-row__text">
            <h2 id="minichat-label">{t('toggle')}</h2>
            {busy && <p role="status">{common('saving')}</p>}
          </div>
          <button type="button" role="switch" className="switch" aria-labelledby="minichat-label" aria-describedby="minichat-reply"
            aria-checked={enabled} disabled={!canEdit || busy} onClick={() => onChange(!enabled)} />
        </div>
        <p id="minichat-reply">{t('reply')}</p>
        <p className="muted">{t('intro')}</p>
        {!canEdit && <p className="alert alert--warn">{t(isManager ? 'locked' : 'readOnly')}</p>}
        <p>{t(hasOa ? 'oaReady' : 'oaMissing')}</p>
        <Link href="/profile" className="btn btn--ghost">{t(hasOa ? 'oaEdit' : 'oaEnter')}</Link>
      </section>
      <section className="card">
        <p>{t('publishHint')}</p>
        <Link href="/builder" className="btn btn--ghost">{t('builder')}</Link>
      </section>
    </>
  );
}

export function MiniChat() {
  const { shop, canEdit, isManager } = useShop();
  const t = useTranslations('profile.miniChat');
  const [data, setData] = useState<Awaited<ReturnType<typeof loadMiniChat>>>();
  const [loadError, setLoadError] = useState<unknown>();
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const load = useCallback(async () => {
    setLoadError(undefined);
    try { setData(await loadMiniChat(shop)); } catch (e) { setLoadError(e); }
  }, [shop.id, shop.appId]);
  useEffect(() => { if (shop.appId) void load(); }, [load, shop.appId]);

  async function change(enabled: boolean) {
    if (!data || !canEdit || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(undefined);
    setNotice('');
    try {
      const result = await saveMiniChat(shop, data.draft, enabled);
      setData({ ...data, draft: result.draft });
      if (result.conflict) setError(new Error(t('conflict')));
      else setNotice(t('saved'));
    } catch (e) {
      setError(e);
    } finally { setBusy(false); inFlight.current = false; }
  }

  return (
    <div className="stack stack--wide">
      <div className="head"><h1>{t('title')}</h1></div>
      <ErrorBox error={error} keep />
      <StatusNotice>{notice}</StatusNotice>
      {!shop.appId ? <section className="card"><p>{t('noApp')}</p><Link className="btn" href="/builder">{t('builder')}</Link></section>
        : !data ? <section className="card">{loadError ? <LoadError error={loadError} onRetry={load} /> : <Loading shape="fields" count={3} />}</section>
        : <MiniChatOptions enabled={data.draft.config.features.miniChat} hasOa={!!data.profile.zaloOaId}
          canEdit={canEdit} isManager={isManager} busy={busy} onChange={change} />}
    </div>
  );
}
