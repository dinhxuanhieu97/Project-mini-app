'use client';
import { MAX_GALLERY, type ContentKind, type ProductStatus, type StockLevel } from '@saas/schema';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { ApiFail, api } from '../../../lib/client';
import { confirmLeave } from '../../../lib/dirty';
import { kindDef, linkOptions as pageLinkOptions, categoryOptions, contentLinkOptions, fieldLabels, toData, toForm, type FormValues } from '../../../lib/forms';
import { vnToday } from '../../../lib/i18n/format';
import { useFormat } from '../../../lib/i18n/provider';
import { useUnsaved } from '../../../lib/useUnsaved';
import { refreshStock, toStockForm, toStockInput, type StockForm } from '../lib/stock';
import { countStatus, hiddenByCategory, inView, statusOf, type StatusView } from '../lib/status';
import { toVariantData, toVariantRows, type VariantRow } from '../lib/variants';
import { GalleryPicker, ImagePicker } from '../../../components/ui/MediaLibrary';
import { ProductCsv } from './ProductCsv';
import { ProductTrash, StatusField, StatusSwitch, StatusTabs } from './ProductStatus';
import { ProductStock } from './ProductStock';
import { ProductVariants } from './ProductVariants';
import { StockEditor } from './StockEditor';
import { useShop } from '../../../components/layout/Shell';
import { LockedButton } from '../../entitlements/components/FeatureLock';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { SelectMenu } from '../../../components/ui/SelectMenu';
import { Loading } from '../../../components/ui/Loading';

interface Item {
  id: string;
  title: string;
  data: Record<string, unknown>;
  imageId: string | null;
  imageUrl: string | null;
  parentId: string | null;
  gallery: { id: string; url: string }[];
  sortOrder: number;
  visible: boolean;
  /** Chờ xuất bản sau khi đổi mẫu: `add` sẽ có, `remove` sẽ gỡ. */
  staged: 'add' | 'remove' | null;
  /** Lúc vào thùng rác; chỉ sản phẩm. */
  trashedAt?: string | null;
  /** Chỉ có ở sản phẩm; null = không theo dõi. */
  stock?: StockLevel[] | null;
}
interface Editing {
  id?: string;
  title: string;
  fields: FormValues;
  imageId: string | null;
  imageUrl: string | null;
  parentId: string;
  gallery: { id: string; url: string }[];
  variants: VariantRow[];
  stock: StockForm;
  sortOrder: string;
  visible: boolean;
}

export function ContentManager({ kind }: { kind: ContentKind }) {
  const { shop, canEdit, features, lockReasons } = useShop();
  const t = useTranslations('content');
  const common = useTranslations('common');
  const ex = useTranslations('common.example');
  const format = useFormat();
  const def = useMemo(() => kindDef(kind, t), [kind, t]);
  const base = `/api/proxy/manage/content/${kind}`;
  const m = shop.id;
  const [items, setItems] = useState<Item[]>();
  const [editing, setEditing] = useState<Editing | null>(null);
  // Bản lúc mở biểu mẫu, để biết đã gõ gì chưa.
  const [opened, setOpened] = useState('');
  useUnsaved(!!editing && JSON.stringify(editing) !== opened);
  const [confirmId, setConfirmId] = useState<string>();
  const [error, setError] = useState<unknown>();
  // Lỗi tải (khác lỗi thao tác): có nút Thử lại.
  const [loadError, setLoadError] = useState<unknown>();
  const [busy, setBusy] = useState(false);

  const [categories, setCategories] = useState<Item[]>([]);
  const [products, setProducts] = useState<Item[]>([]);
  const [posts, setPosts] = useState<Item[]>([]);
  const hasParent = !!def.parent;
  const hasLink = def.fields.some((f) => f.type === 'link');

  const isProduct = kind === 'product';
  const ts = useTranslations('content.status');
  const [view, setView] = useState<StatusView>('all');
  const [trash, setTrash] = useState<Item[]>([]);
  const [notice, setNotice] = useState<{ text: string; undo?: () => void }>();
  const undoButton = useRef<HTMLButtonElement>(null);
  // Dòng vừa bấm biến khỏi danh sách: đưa con trỏ tới Hoàn tác để người dùng bàn phím không bị mất chỗ.
  useEffect(() => undoButton.current?.focus({ preventScroll: true }), [notice]);

  const load = useCallback(async () => {
    const [list, trashed] = await Promise.all([api<Item[]>(base, { merchantId: m }), isProduct ? api<Item[]>('/api/proxy/manage/products/trash', { merchantId: m }) : []]);
    setItems(list);
    setTrash(trashed);
  }, [base, isProduct, m]);
  // Thử lại phải tải cả danh mục, sản phẩm và bài viết để chọn trong biểu mẫu, không chỉ danh sách.
  const reload = useCallback(() => {
    setLoadError(undefined);
    const list = (k: ContentKind) => api<Item[]>(`/api/proxy/manage/content/${k}`, { merchantId: m });
    load().catch(setLoadError);
    if (hasParent || hasLink) list('category').then(setCategories).catch(setLoadError);
    if (hasLink) list('product').then(setProducts).catch(setLoadError);
    if (hasLink) list('post').then(setPosts).catch(setLoadError);
  }, [load, hasParent, hasLink, m]);
  useEffect(() => reload(), [reload]);

  // Danh mục vừa sửa thì cây phải mới theo.
  const tree = categoryOptions(kind === 'category' ? (items ?? []) : categories);
  const parentLabel = (id: string | null) => tree.find((c) => c.id === id)?.label;
  const linkOptions = [...pageLinkOptions(t), ...contentLinkOptions({ categories, products, posts }, t)];
  // Danh mục chỉ 2 cấp: chỉ chọn được danh mục chính, và mục đang có con thì phải ở cấp chính.
  const hasChildren = kind === 'category' && !!editing?.id && (items ?? []).some((i) => i.parentId === editing.id);
  const parentChoices = kind === 'category' ? (hasChildren ? [] : tree.filter((c) => c.root && c.id !== editing?.id)) : tree;

  // Danh mục xếp theo cây: danh mục con nằm ngay dưới danh mục chính.
  const rows = kind === 'category' ? tree.flatMap((c) => items?.filter((i) => i.id === c.id) ?? []) : (items ?? []).filter(isProduct ? inView(view) : () => true);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await action();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const open = (item?: Item) => {
    // Bấm Sửa mục khác khi đang gõ dở cũng là bỏ nội dung đang gõ.
    if (!confirmLeave()) return;
    setError(undefined);
    setNotice(undefined);
    const fields = toForm(kind, item?.data);
    if (!item && kind === 'post') fields.publishedAt = vnToday();
    const next: Editing = {
      id: item?.id,
      title: item?.title ?? '',
      fields,
      imageId: item?.imageId ?? null,
      imageUrl: item?.imageUrl ?? null,
      parentId: item?.parentId ?? '',
      gallery: item?.gallery ?? [],
      variants: toVariantRows(item?.data),
      stock: toStockForm(item?.stock),
      sortOrder: String(item?.sortOrder ?? items?.length ?? 0),
      visible: item?.visible ?? true,
    };
    setOpened(JSON.stringify(next));
    setEditing(next);
  };

  function save(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    void run(async () => {
      let stock;
      const data: Record<string, unknown> = { ...toData(kind, editing.fields), ...(def.gallery ? { gallery: editing.gallery.map((g) => g.id) } : {}) };
      if (kind === 'product') {
        const variants = toVariantData(editing.variants);
        data.variants = variants;
        // Tính năng bị tắt giữa lúc đang điền: không gửi phần tồn kho đã ẩn, không thì không lưu được nữa (S557).
        stock = editing.stock.saved || features.stock ? toStockInput(editing.stock, variants.map((v) => v.id)) : undefined;
        // Có biến thể thì giá do biến thể quyết định.
        if (variants.length) {
          delete data.price;
          delete data.originalPrice;
          delete data.unit;
        }
      }
      const json = {
        title: editing.title,
        data,
        imageId: editing.imageId,
        parentId: editing.parentId || null,
        sortOrder: Number(editing.sortOrder) || 0,
        visible: editing.visible,
        ...(stock ? { stock } : {}),
      };
      try {
        await api(editing.id ? `${base}/${editing.id}` : base, { method: editing.id ? 'PUT' : 'POST', json, merchantId: m });
      } catch (err) {
        // Có đơn mới trong lúc mở form: lấy số mới nhất, giữ mọi thứ đang gõ để chủ shop xem lại rồi lưu tiếp.
        if (err instanceof ApiFail && err.code === 'STOCK_CHANGED') {
          const fresh = await api<Item[]>(base, { merchantId: m });
          setItems(fresh);
          setEditing((cur) => cur && { ...cur, stock: refreshStock(cur.stock, fresh.find((i) => i.id === cur.id)?.stock) });
        }
        // Máy chủ đã nhận (2xx): đóng biểu mẫu và tải lại danh sách, kẻo bấm Lưu lần nữa thành hai mục (S481).
        if (err instanceof ApiFail && err.code === 'BAD_RESPONSE') {
          setEditing(null);
          await load().catch(() => undefined);
        }
        throw err;
      }
      setEditing(null);
      await load();
    });
  }

  /** Đổi trạng thái một sản phẩm; `undo` là trạng thái để quay về khi bấm Hoàn tác. */
  const setStatus = (it: Item, status: ProductStatus, text: string, undo?: ProductStatus) =>
    run(async () => {
      await api(`/api/proxy/manage/products/${it.id}/status`, { method: 'PUT', json: { status }, merchantId: m });
      await load();
      setNotice({ text, undo: undo && (() => void setStatus(it, undo, ts('undone', { name: it.title }))) });
    });
  const sell = (it: Item, on: boolean) =>
    setStatus(
      it,
      on ? 'published' : 'draft',
      ts(!on ? 'nowDraft' : it.staged === 'add' ? 'nowPending' : hiddenByCategory(it.parentId, categories) ? 'nowBlocked' : 'nowPublished', { name: it.title }),
      statusOf(it),
    );

  const remove = (id: string) =>
    run(async () => {
      // Đóng xác nhận trước: máy chủ từ chối (danh mục còn đang dùng) thì chỉ còn lại thông báo lỗi.
      setConfirmId(undefined);
      await api(`${base}/${id}`, { method: 'DELETE', merchantId: m });
      if (editing?.id === id) setEditing(null);
      await load();
      const gone = trash.find((t) => t.id === id);
      if (gone) setNotice({ text: ts('purged', { name: gone.title }) });
    });

  const set = (patch: Partial<Editing>) => setEditing((cur) => cur && { ...cur, ...patch });
  const setField = (name: string, value: string) => setEditing((cur) => cur && { ...cur, fields: { ...cur.fields, [name]: value } });

  const detail = (it: Item) => {
    const variants = Array.isArray(it.data.variants) ? it.data.variants.length : 0;
    const price = format.vnd(Number(it.data.price));
    return [
      ...(kind === 'product' ? [variants ? t('list.from', { price }) : price, ...(variants ? [t('list.variants', { n: variants })] : []), parentLabel(it.parentId) ?? t('list.uncategorized')] : []),
      ...(kind === 'branch' ? [String(it.data.address)] : []),
      ...(kind === 'category' && it.parentId ? [t('list.childOf', { name: parentLabel(it.parentId) ?? '' })] : []),
      t('list.order', { n: String(it.sortOrder) }),
      ...(isProduct || it.visible ? [] : [t('list.hidden')]),
    ].join(' · ');
  };

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>{def.title}</h1>
        {canEdit && !editing && (
          <button type="button" className="btn" onClick={() => open()}>
            {def.addLabel}
          </button>
        )}
      </div>
      {kind === 'product' && !editing && <ProductCsv
          // Tải lại cả danh mục: nhập CSV có thể tạo danh mục mới.
          onImported={reload}
        />}
      <ErrorBox error={error} labels={fieldLabels(kind, t)} />
      {loadError !== undefined && <LoadError error={loadError} onRetry={reload} />}
      {isProduct && (
        <div className="notice-top">
          <StatusNotice keep={!!notice?.undo} onDismiss={() => setNotice(undefined)}>
            {notice && (
              <>
                {notice.text}{' '}
                {notice.undo && (
                  <button type="button" className="btn btn--link" ref={undoButton} onClick={notice.undo}>
                    {ts('undo')}
                  </button>
                )}
              </>
            )}
          </StatusNotice>
        </div>
      )}

      {!editing && items?.some((i) => i.staged) && (
        <div className="alert alert--warn" role="status">
          {t('staged.help')} <Link href="/builder">{t('staged.open')}</Link>
        </div>
      )}
      {editing && (
        <form className="card" onSubmit={save}>
          <h2>{editing.id ? def.editLabel : def.addLabel}</h2>
          <fieldset className="form-cols" disabled={busy}>
            <label className="field">
              <span>{def.titleLabel}</span>
              <input value={editing.title} placeholder={def.titleExample} required maxLength={120} onChange={(e) => set({ title: e.target.value })} />
            </label>
            {def.parent && (
              <SelectMenu label={def.parent.label} value={editing.parentId} onChange={(parentId) => set({ parentId })}
                options={[{ value: '', label: def.parent.none }, ...parentChoices.map((c) => ({ value: c.id, label: c.label }))]}>
                {hasChildren && <small className="muted">{t('form.hasChildren')}</small>}
              </SelectMenu>
            )}
            {def.fields
              .filter((f) => !(kind === 'product' && editing.variants.length > 0 && (f.name === 'price' || f.name === 'originalPrice' || f.name === 'unit')))
              .map((f) =>
              f.type === 'bool' ? (
                <label className="check" key={f.name}>
                  <input type="checkbox" checked={editing.fields[f.name] === 'true'} onChange={(e) => setField(f.name, String(e.target.checked))} /> {f.label}
                </label>
              ) : f.type === 'link' ? (
                <SelectMenu key={f.name} label={f.label} value={editing.fields[f.name] ?? ''} required={f.required} onChange={(value) => setField(f.name, value)}
                  placeholder={f.required ? t('form.choose') : undefined}
                  options={[
                    ...(f.required ? [] : [{ value: '', label: t('form.noLink') }]),
                    ...linkOptions,
                    ...(editing.fields[f.name] && !linkOptions.some((o) => o.value === editing.fields[f.name]) ? [{ value: editing.fields[f.name]!, label: t('form.currentLink') }] : []),
                  ]}>
                  {f.hint && <small className="muted">{f.hint}</small>}
                </SelectMenu>
              ) : (
              <label className="field" key={f.name}>
                <span>{f.label}</span>
                {f.type === 'textarea' ? (
                  <textarea rows={5} placeholder={f.example} value={editing.fields[f.name]} maxLength={f.max} onChange={(e) => setField(f.name, e.target.value)} />
                ) : (
                  <input
                    type={f.type === 'date' ? 'date' : 'text'}
                    inputMode={f.type === 'money' || f.type === 'number' ? 'numeric' : undefined}
                    value={editing.fields[f.name]}
                    placeholder={f.example}
                    required={f.required}
                    maxLength={f.max}
                    onChange={(e) => setField(f.name, e.target.value)}
                  />
                )}
                {f.hint && <small className="muted">{f.hint}</small>}
              </label>
              ),
            )}
            {kind === 'product' && <ProductVariants rows={editing.variants} onChange={(variants) => set({ variants })} stock={editing.stock.track && (editing.stock.saved || features.stock) ? editing.stock : undefined} onStock={(stock) => set({ stock })} />}
            {kind === 'product' && (editing.stock.saved || features.stock ? (
              <ProductStock form={editing.stock} hasVariants={editing.variants.length > 0} onChange={(stock) => set({ stock })} />
            ) : (
              <LockedButton className="btn btn--ghost form-cols__full" label={common('lock.stock')} reason={lockReasons.stock} />
            ))}
            <ImagePicker label={t('form.image')} url={editing.imageUrl} onPick={(m) => set({ imageId: m?.id ?? null, imageUrl: m?.url ?? null })} />
            {def.gallery && <GalleryPicker label={t('form.gallery')} items={editing.gallery} max={MAX_GALLERY} onChange={(gallery) => set({ gallery })} />}
            <label className="field">
              <span>{t('form.order')}</span>
              <input inputMode="numeric" placeholder={ex('number', { n: 1 })} value={editing.sortOrder} onChange={(e) => set({ sortOrder: e.target.value.replace(/\D/g, '') })} />
            </label>
            {isProduct ? (
              <StatusField on={editing.visible} onChange={(visible) => set({ visible })} />
            ) : (
              <label className="check">
                <input type="checkbox" checked={editing.visible} onChange={(e) => set({ visible: e.target.checked })} /> {t('form.visible')}
              </label>
            )}
            <div className="actions">
              <button className="btn">{busy ? common('saving') : common('saveButton')}</button>
              <button type="button" className="btn btn--ghost" onClick={() => setEditing(null)}>
                {common('cancel')}
              </button>
            </div>
          </fieldset>
        </form>
      )}

      {isProduct && items && (items.length > 0 || trash.length > 0) && <StatusTabs view={view} counts={countStatus(items, trash.length)} onChange={setView} />}
      {!items ? (
        !error && loadError === undefined && <Loading count={6} size="m" />
      ) : isProduct && view === 'trash' ? (
        <ProductTrash
          items={trash}
          canEdit={canEdit}
          busy={busy}
          onRestore={(it) => setStatus(it, 'draft', ts('restored', { name: it.title }))}
          onDelete={(it) => remove(it.id)}
        />
      ) : items.length === 0 ? (
        <div className="card muted">{def.empty}</div>
      ) : rows.length === 0 && view !== 'all' ? (
        <div className="card muted">{ts(view === 'published' ? 'emptyPublished' : 'emptyDraft')}</div>
      ) : (
        <ul className={kind === 'category' ? 'list' : 'list list--cols'}>
          {rows.map((it) => (
            <li key={it.id} className={kind === 'category' && it.parentId ? 'card row row--child' : 'card row'}>
              {it.imageUrl ? <img src={it.imageUrl} alt="" /> : <div className="row__noimg" />}
              <div className="row__body">
                <strong>{it.title}</strong>
                {it.staged && <span className={`badge ${it.staged === 'add' ? 'badge--new' : 'badge--overdue'} row__staged`}>{t(`staged.${it.staged}`)}</span>}
                <small className="muted">
                  {detail(it)}
                </small>
                {isProduct && it.visible && hiddenByCategory(it.parentId, categories) && <small className="sell__blocked">{ts('categoryHidden')}</small>}
              </div>
              {isProduct && <StatusSwitch title={it.title} on={it.visible} pending={it.staged === 'add'} canEdit={canEdit} disabled={busy || editing?.id === it.id} onChange={(on) => sell(it, on)} />}
              {canEdit &&
                (confirmId === it.id ? (
                  <div className="actions">
                    <button type="button" className="btn btn--danger" disabled={busy} onClick={() => remove(it.id)}>
                      {t('list.confirmDelete')}
                    </button>
                    <button type="button" className="btn btn--ghost" onClick={() => setConfirmId(undefined)}>
                      {t('list.keep')}
                    </button>
                  </div>
                ) : (
                  <div className="actions">
                    <button type="button" className="btn btn--ghost" onClick={() => open(it)} aria-label={t('list.editItem', { name: it.title })}>
                      {t('list.edit')}
                    </button>
                    {isProduct ? (
                      <button
                        type="button"
                        className="btn btn--ghost"
                        disabled={busy || editing?.id === it.id}
                        onClick={() => setStatus(it, 'trash', ts('nowTrashed', { name: it.title }), statusOf(it))}
                        aria-label={ts('toTrash', { name: it.title })}
                      >
                        {ts('delete')}
                      </button>
                    ) : (
                      <button type="button" className="btn btn--danger" onClick={() => setConfirmId(it.id)} aria-label={t('list.deleteItem', { name: it.title })}>
                        {t('list.delete')}
                      </button>
                    )}
                  </div>
                ))}
              {kind === 'product' && (
                <StockEditor item={it} canEdit={canEdit} merchantId={m} onSaved={(saved) => setItems((list) => list?.map((x) => (x.id === saved.id ? saved : x)))} onStale={load} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
