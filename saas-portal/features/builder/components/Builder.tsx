'use client';
import type { BlockData } from '@saas/blocks';
import type { AppConfig, StagedCounts } from '@saas/schema';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { AUTOSAVE_MS, saveStatus, shouldAutosave } from '../lib/autosave';
import { canRedo, canUndo, commit, redo, replacePresent, startHistory, undo, type History as UndoHistory } from '../lib/history';
import { checkConfig, sameConfig, withBlocks, NAV_BLOCK_ID } from '../lib/builder';
import { api, ApiFail, isPublishReplace, isRevisionConflict } from '../../../lib/client';
import { useUnsaved } from '../../../lib/useUnsaved';
import { categoryOptions, contentLinkOptions } from '../../../lib/forms';
import { PublishConfirm } from './PublishConfirm';
import { PublishedDialog } from './PublishedDialog';
import { PublishWarning } from '../../setup/components/PublishWarning';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { BlockList } from './BlockList';
import { NavBlock } from './NavBlock';
import { CatalogOptions } from './fields';
import { History } from './History';
import { ReleaseConfirm } from './ReleaseConfirm';
import { currentVersion, type Release } from '../lib/releases';
import { Preview } from './Preview';
import { SwitchedNotice } from './SwitchedNotice';
import { useBlockData } from './useBlockData';
import { NavEditor, ThemeEditor } from './Settings';
import { ReloadBlockData } from './ShopLogoField';
import { ColorPendingContext } from '../../../components/ui/ColorField';
import { draftBlock, publishBlock } from '../lib/publish-gate';
import { Loading } from '../../../components/ui/Loading';

interface Draft {
  revision: number;
  config: AppConfig;
  templateId: string | null;
  /** Còn giao diện trước khi đổi mẫu, hoặc nội dung chờ xuất bản, để quay lại. */
  restorable: boolean;
  staged: StagedCounts;
}

const TABS = ['blocks', 'theme', 'nav', 'history'] as const;

export function Builder({ runtimeUrl }: { runtimeUrl: string }) {
  const { shop, canEdit, isManager, emailVerified } = useShop();
  const t = useTranslations('builder');
  const content = useTranslations('content');
  // Ô màu đang chờ bấm OK, theo mã ô. Màu chưa áp dụng không nằm trong bản nháp nên phải chặn lưu và xuất bản (S225).
  const [pendingColor, setPendingColor] = useState<Record<string, boolean>>({});
  const reportColor = useCallback((key: string, on: boolean) => setPendingColor((p) => (!!p[key] === on ? p : { ...p, [key]: on })), []);
  const pendingColors = Object.values(pendingColor).filter(Boolean).length;
  const base = `/api/proxy/manage/apps/${shop.appId}`;
  const m = shop.id;
  const [saved, setSaved] = useState<Draft>();
  // Bản đang sửa nằm trong lịch sử để Hoàn tác / Làm lại; `config` là bước hiện tại.
  const [hist, setHist] = useState<UndoHistory<AppConfig>>();
  const config = hist?.present;
  const edit = useCallback(
    (next: AppConfig | ((c: AppConfig) => AppConfig)) => setHist((h) => h && commit(h, typeof next === 'function' ? next(h.present) : next, Date.now(), sameConfig)),
    [],
  );
  const savedRef = useRef<Draft | undefined>(undefined);
  const configRef = useRef<AppConfig | undefined>(undefined);
  const inflight = useRef<Promise<void> | undefined>(undefined);
  const [confirming, setConfirming] = useState(false);
  const [replaceWarning, setReplaceWarning] = useState<string>();
  const [restoring, setRestoring] = useState<number>();
  const [published, setPublished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [autoFailed, setAutoFailed] = useState(false);
  const [releases, setReleases] = useState<Release[]>([]);
  const [releasesReady, setReleasesReady] = useState(false);
  const liveVersion = currentVersion(releases);
  const [dataVersion, setDataVersion] = useState(0);
  const data = useBlockData(shop.id, dataVersion);
  const reloadData = useCallback(() => setDataVersion((v) => v + 1), []);
  const [tab, setTab] = useState<(typeof TABS)[number]>('blocks');
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const loadDraft = useCallback(async () => {
    const d = await api<Draft>(`${base}/draft`, { merchantId: m });
    setSaved(d);
    setHist(startHistory(d.config));
  }, [base, m]);
  const loadReleases = useCallback(async () => {
    const latest = await api<Release[]>(`${base}/releases`, { merchantId: m });
    setReleases(latest);
    setReleasesReady(true);
    return latest;
  }, [base, m]);

  useEffect(() => {
    Promise.all([loadDraft(), loadReleases()]).catch(setError);
  }, [loadDraft, loadReleases]);

  const catalog = useMemo(() => {
    const categories = (data?.categories ?? []).map((c) => ({ id: c.id, title: c.name, parentId: c.parentId ?? null }));
    const products = (data?.products ?? []).map((p) => ({ id: p.id, title: p.name }));
    return { categories: categoryOptions(categories), links: contentLinkOptions({ categories, products, posts: data?.news ?? [] }, content) };
  }, [data, content]);
  const checked = useMemo(() => config && checkConfig(config, t), [config, t]);
  const dirty = !!config && !!saved && !sameConfig(config, saved.config);

  savedRef.current = saved;
  configRef.current = config;
  useUnsaved(dirty);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError(undefined);
    setNotice('');
    try {
      setNotice(await action());
    } catch (e) {
      // Cần đồng ý đưa cửa hàng khác về bản nháp: giữ hộp xác nhận, hiện cảnh báo trong đó.
      if (isPublishReplace(e)) return setReplaceWarning(e.message);
      setConfirming(false);
      setRestoring(undefined);
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  /** Ghi bản đang sửa lên máy chủ. Máy chủ trả config đã chuẩn hóa kèm revision mới. */
  function persist(): Promise<void> {
    const sent = configRef.current!;
    const base0 = savedRef.current!;
    const p = (async () => {
      if (sameConfig(sent, base0.config)) return;
      const d = await api<Draft>(`${base}/draft`, { method: 'PUT', merchantId: m, json: { revision: base0.revision, config: sent } });
      savedRef.current = d;
      setSaved(d);
      // Trong lúc lưu người dùng có thể đã sửa tiếp: chỉ thay bằng bản chuẩn hóa nếu chưa sửa gì thêm.
      setHist((h) => (h && sameConfig(h.present, sent) ? replacePresent(h, d.config) : h));
    })();
    inflight.current = p;
    return p;
  }

  /** Lưu nháp nếu có thay đổi; đợi lần tự lưu đang chạy xong trước để không gửi hai bản cùng revision. */
  async function saveDraft() {
    await inflight.current?.catch(() => undefined);
    if (!sameConfig(configRef.current!, savedRef.current!.config)) await persist();
  }

  const save = () =>
    run(async () => {
      const blocked = draftBlock(pendingColors);
      if (blocked) throw new Error(t(`gate.${blocked}`));
      await saveDraft();
      return t('notice.draftSaved');
    });
  const publish = () =>
    run(async () => {
      const blocked = publishBlock({ pendingColors, emailVerified });
      if (blocked) throw new Error(t(`gate.${blocked}`));
      const latest = await loadReleases();
      if (currentVersion(latest) !== liveVersion) {
        setConfirming(false);
        throw new Error(t('release.changed'));
      }
      let r: Release;
      try {
        await saveDraft();
        r = await api(`${base}/releases`, { method: 'POST', merchantId: m, json: { revision: savedRef.current!.revision, replaceOtherShop: !!replaceWarning } });
      } catch (e) {
        // Nháp đã đổi ở nơi khác: phần so sánh trong hộp xác nhận không còn đúng, phải tải bản mới rồi xác nhận lại.
        if (isRevisionConflict(e)) throw new ApiFail(409, 'REVISION_CONFLICT', t('release.draftConflict'));
        throw e;
      }
      setSaved((s) => s && { ...s, restorable: false, staged: { add: 0, remove: 0 } });
      reloadData();
      setReleases([r, ...latest.map((release) => ({ ...release, published: false }))]);
      setConfirming(false);
      setReplaceWarning(undefined);
      setPublished(true);
      return t('notice.published', { version: r.version });
    });
  const rollback = (version: number) =>
    run(async () => {
      const latest = await loadReleases();
      if (currentVersion(latest) !== liveVersion) throw new Error(t('release.changed'));
      const restored = await api<Release>(`${base}/releases/${version}/rollback`, { method: 'POST', merchantId: m, json: { replaceOtherShop: !!replaceWarning } });
      setReplaceWarning(undefined);
      setReleases(latest.map((release) => ({ ...release, published: release.version === restored.version })));
      setRestoring(undefined);
      return t('notice.restored', { version: restored.version });
    });

  /** Đổi mẫu và quay lại đều ghi bản nháp ngay trên máy chủ; nút Hoàn tác vẫn lùi được bước này. */
  async function writeTemplate(path: string, json: object) {
    const d = await api<Draft>(`${base}/draft/${path}`, { method: 'POST', merchantId: m, json: { revision: savedRef.current!.revision, ...json } });
    savedRef.current = d;
    setSaved(d);
    setSelected(null);
    edit(d.config);
    reloadData();
  }
  /** Lưu bản đang sửa rồi sang Kho mẫu để chọn mẫu mới; trang đó đọc lại bản nháp đã lưu. */
  const openSwitch = () =>
    run(async () => {
      const blocked = draftBlock(pendingColors);
      if (blocked) throw new Error(t(`gate.${blocked}`));
      await saveDraft();
      setConfirming(false);
      router.push('/kho-mau');
      return '';
    });
  const restoreTemplate = () =>
    run(async () => {
      await inflight.current?.catch(() => undefined);
      await writeTemplate('template/restore', {});
      return t('notice.templateRestored');
    });

  const conflict = isRevisionConflict(error);

  // Tự lưu: ngừng sửa AUTOSAVE_MS thì lưu. Lỗi mạng không lặp vô hạn, sửa tiếp mới thử lại. Xung đột thì dừng để người dùng quyết.
  const valid = !!checked?.ok;
  useEffect(() => setAutoFailed(false), [config]);
  useEffect(() => {
    if (saving || confirming || restoring !== undefined || autoFailed || !shouldAutosave({ dirty, valid, canEdit, busy, conflict })) return;
    const timer = setTimeout(async () => {
      setSaving(true);
      try {
        await saveDraft();
      } catch (e) {
        if (isRevisionConflict(e)) setError(e);
        else setAutoFailed(true);
      } finally {
        setSaving(false);
      }
    }, AUTOSAVE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, dirty, valid, canEdit, busy, conflict, saving, autoFailed, confirming, restoring]);

  // Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y. Đang gõ trong ô nhập thì để trình duyệt tự hoàn tác chữ.
  useEffect(() => {
    if (!canEdit || confirming || restoring !== undefined) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        setHist((h) => h && undo(h));
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        setHist((h) => h && redo(h));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canEdit, confirming, restoring]);

  if (!config || !checked) return error ? <LoadError error={error} /> : <Loading shape="page" count={8} />;
  const blocked = !canEdit || busy;
  const draftGate = draftBlock(pendingColors);
  const publishGate = publishBlock({ pendingColors, emailVerified });
  const errorCount = Object.keys(checked.blockErrors).length;

  const status = saveStatus({ dirty, valid, canEdit, busy, conflict, saving, failed: autoFailed });

  return (
    <ReloadBlockData.Provider value={reloadData}>
    <ColorPendingContext.Provider value={reportColor}>
    <div className="builder">
      <div className="stack">
        <div className="toolbar">
          <h1>{t('title')}</h1>
          <div className="toolbar__edit">
            <button type="button" className="btn btn--link" disabled={blocked || !canUndo(hist!)} onClick={() => setHist((h) => h && undo(h))} title={t('bar.undoTip')}>
              {t('bar.undo')}
            </button>
            <button type="button" className="btn btn--link" disabled={blocked || !canRedo(hist!)} onClick={() => setHist((h) => h && redo(h))} title={t('bar.redoTip')}>
              {t('bar.redo')}
            </button>
            <button type="button" className="btn btn--link" disabled={!dirty || busy} onClick={() => edit(saved!.config)}>
              {t('bar.discard')}
            </button>
            {isManager && (
              <button type="button" className="btn btn--ghost" disabled={blocked || !checked.ok || !!draftGate} onClick={openSwitch}>
                {t('bar.switch')}
              </button>
            )}
          </div>
        </div>
        <div className={`toolbar__save${status === 'failed' || status === 'invalid' ? ' toolbar__save--long' : ''}`}>
          <span className="muted" role="status">
            {t(`status.${status}`)}
          </span>
          <button type="button" className="btn btn--ghost" disabled={blocked || !dirty || !checked.ok || !!draftGate} onClick={save}>
            {t('bar.save')}
          </button>
          <button type="button" className="btn" disabled={blocked || !releasesReady || saving || conflict || !checked.ok || !!publishGate} title={publishGate ? t(`gate.${publishGate}`) : undefined} onClick={() => setConfirming(true)}>
            {t(dirty ? 'bar.savePublish' : 'bar.publish')}
          </button>
        </div>
        {/* Chưa xác minh email thì dải nhắc chung ở đầu trang đã nói lý do và có nút gửi lại, không nhắc lần hai. */}
        {draftGate && (
          <div className="alert alert--warn" role="status">
            {t(`gate.${draftGate}`)}
          </div>
        )}
        {isManager && saved?.restorable && <SwitchedNotice merchantId={m} staged={saved.staged} disabled={blocked} onRestore={restoreTemplate} />}
        <PublishWarning version={liveVersion ?? 0} />
        {published && <PublishedDialog appUrl={`${runtimeUrl}/?merchantId=${shop.id}`} onClose={() => setPublished(false)} />}
        {confirming && (
          <PublishConfirm
            base={base}
            merchantId={m}
            draft={config}
            staged={saved?.staged ?? { add: 0, remove: 0 }}
            shopName={shop.name}
            liveVersion={liveVersion}
            busy={busy}
            onConfirm={publish}
            warning={replaceWarning}
            onCancel={() => { setConfirming(false); setReplaceWarning(undefined); }}
          />
        )}
        {restoring !== undefined && (
          <ReleaseConfirm
            shopName={shop.name} liveVersion={liveVersion} targetVersion={restoring} busy={busy}
            onConfirm={() => rollback(restoring)} warning={replaceWarning} onCancel={() => { setRestoring(undefined); setReplaceWarning(undefined); }}
          />
        )}
        <ErrorBox error={error} />
        {conflict && (
          <button type="button" className="btn btn--ghost" onClick={() => run(async () => (await Promise.all([loadDraft(), loadReleases()]), t('notice.draftLoaded')))}>
            {t(dirty ? 'release.loadLatestDiscard' : 'release.loadLatest')}
          </button>
        )}
        {notice && (
          <StatusNotice>
            {notice}
          </StatusNotice>
        )}
        {!checked.ok && (
          <div className="alert alert--error">
            {t('errors.notSaved')}{errorCount > 0 && ` ${t('errors.blocks', { n: errorCount })}`}
            {checked.otherErrors.map((e) => (
              <div key={e}>{e}</div>
            ))}
          </div>
        )}
        <div className="tabs">
          {TABS.map((key) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
              {t(`tab.${key}`)}
            </button>
          ))}
        </div>
        {tab === 'blocks' && (
          <CatalogOptions.Provider value={{ ...catalog, phone: data?.profile?.phone, profileLoaded: data !== undefined }}>
          <BlockList
            blocks={config.pages.home.blocks}
            errors={checked.blockErrors}
            selected={selected}
            disabled={blocked}
            shopName={shop.name}
            theme={config.theme}
            data={data}
            onSelect={setSelected}
            onChange={(blocks) => edit((c) => withBlocks(c, blocks))}
          />
          <NavBlock config={config} open={selected === NAV_BLOCK_ID} disabled={blocked} onToggle={setSelected} onChange={(next) => edit(() => next)} />
          </CatalogOptions.Provider>
        )}
        {tab === 'theme' && <ThemeEditor config={config} disabled={blocked} onChange={edit} />}
        {tab === 'nav' && <NavEditor config={config} disabled={blocked} onChange={edit} />}
        {tab === 'history' && <History releases={releases} disabled={blocked} onRollback={setRestoring} />}
      </div>
      <Preview
        config={checked.preview}
        data={data}
        shopName={shop.name}
        selected={selected}
        onBlocksChange={blocked ? undefined : (blocks) => edit((c) => withBlocks(c, blocks))}
        onSelect={(id) => {
          setTab('blocks');
          setSelected(id);
          requestAnimationFrame(() => document.getElementById(`edit-${id}`)?.scrollIntoView({ block: 'nearest' }));
        }}
      />
    </div>
    </ColorPendingContext.Provider>
    </ReloadBlockData.Provider>
  );
}
