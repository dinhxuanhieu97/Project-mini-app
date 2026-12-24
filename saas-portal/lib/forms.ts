/** Định nghĩa form cho từng loại nội dung và chuyển đổi form ⇄ dữ liệu API. Mã thuần, có test. */
import { SYSTEM_PAGES, type ContentKind, type Link, type SystemPage } from '@saas/schema';
import type { T } from './i18n/messages';

type Text = T<'content'>;

interface FieldRule {
  name: string;
  type: 'text' | 'money' | 'number' | 'date' | 'link' | 'textarea' | 'bool';
  required?: boolean;
  max?: number;
}
export interface Field extends FieldRule {
  label: string;
  hint?: string;
  /** Ví dụ mờ trong ô gõ chữ, số. */
  example?: string;
}

export interface KindDef {
  title: string;
  titleLabel: string;
  titleExample: string;
  addLabel: string;
  editLabel: string;
  empty: string;
  /** Nhãn ô chọn danh mục (chỉ danh mục và sản phẩm). */
  parent?: { label: string; none: string };
  gallery?: boolean;
  fields: Field[];
}

/** Các ô của từng loại nội dung. Chữ hiện ra nằm ở `messages/<ngôn ngữ>/content.json`, xem `kindDef`. */
export const FIELDS: Record<ContentKind, FieldRule[]> = {
  banner: [
    { name: 'subtitle', type: 'text', max: 120 },
    { name: 'link', type: 'link' },
  ],
  service: [
    { name: 'price', type: 'money', required: true },
    { name: 'originalPrice', type: 'money' },
    { name: 'sessions', type: 'number' },
    { name: 'durationMin', type: 'number' },
  ],
  promotion: [
    { name: 'label', type: 'text', max: 120 },
    { name: 'highlight', type: 'text', required: true, max: 30 },
    { name: 'note', type: 'text', max: 120 },
    { name: 'ctaLabel', type: 'text', required: true, max: 20 },
    { name: 'link', type: 'link', required: true },
  ],
  post: [
    { name: 'tag', type: 'text', max: 30 },
    { name: 'publishedAt', type: 'date', required: true },
    { name: 'body', type: 'textarea', max: 20000 },
  ],
  branch: [
    { name: 'address', type: 'text', required: true, max: 120 },
    { name: 'phone', type: 'text', max: 20 },
    { name: 'hours', type: 'text', max: 120 },
  ],
  category: [],
  product: [
    { name: 'price', type: 'money', required: true },
    { name: 'originalPrice', type: 'money' },
    { name: 'unit', type: 'text', max: 30 },
    { name: 'featured', type: 'bool' },
    { name: 'description', type: 'textarea', max: 5000 },
  ],
};

export function kindDef(kind: ContentKind, t: Text): KindDef {
  const text = (key: string) => t(`${kind}.${key}` as 'product.title');
  return {
    title: text('title'),
    titleLabel: text('titleLabel'),
    titleExample: text('titleExample'),
    addLabel: text('addLabel'),
    editLabel: text('editLabel'),
    empty: text('empty'),
    ...(kind === 'category' || kind === 'product' ? { parent: { label: text('parent'), none: text('parentNone') } } : {}),
    ...(kind === 'product' ? { gallery: true } : {}),
    fields: FIELDS[kind].map((f) => ({
      ...f,
      label: text(`fields.${f.name}`),
      ...(t.has(`${kind}.hints.${f.name}` as 'product.title') ? { hint: text(`hints.${f.name}`) } : {}),
      ...(t.has(`${kind}.examples.${f.name}` as 'product.title') ? { example: text(`examples.${f.name}`) } : {}),
    })),
  };
}

/** Tên ô trên form của một loại nội dung, để báo lỗi đúng chữ chủ shop đang thấy. */
export function fieldLabels(kind: ContentKind, t: Text): Record<string, string> {
  const def = kindDef(kind, t);
  return {
    title: def.titleLabel,
    ...(def.parent ? { parentId: def.parent.label } : {}),
    ...Object.fromEntries(def.fields.map((f) => [f.name, f.label])),
    ...(kind === 'product' ? { variants: t('product.fields.variants') } : {}),
  };
}

export const linkOptions = (t: Text): { value: string; label: string }[] => [
  ...SYSTEM_PAGES.map((p) => ({ value: `page:${p}`, label: t('link.page', { page: t(`page.${p}`) }) })),
  { value: 'follow_oa', label: t('link.followOa') },
  { value: 'chat_oa', label: t('link.chatOa') },
];

export function linkToValue(link: Link | undefined): string {
  if (!link) return '';
  if (link.kind === 'page') return `page:${link.page}`;
  if (link.kind === 'follow_oa' || link.kind === 'chat_oa' || link.kind === 'call') return link.kind;
  return `${link.kind}:${link.id}`;
}

export function valueToLink(value: string): Link | undefined {
  if (!value) return undefined;
  const [kind, arg] = value.split(':') as [string, string | undefined];
  if (kind === 'follow_oa' || kind === 'chat_oa' || kind === 'call') return { kind };
  if (kind === 'page') return { kind, page: arg as SystemPage };
  return { kind: kind as 'product', id: arg! };
}

export type FormValues = Record<string, string>;

export function toForm(kind: ContentKind, data: Record<string, unknown> = {}): FormValues {
  return Object.fromEntries(
    FIELDS[kind].map((f) => [f.name, f.type === 'link' ? linkToValue(data[f.name] as Link | undefined) : String(data[f.name] ?? '')]),
  );
}

/** Ô trống thì bỏ trường. Số tiền cho phép gõ dấu chấm/phẩy ngăn cách. Máy chủ vẫn kiểm lại. */
export function toData(kind: ContentKind, form: FormValues): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of FIELDS[kind]) {
    const raw = (form[f.name] ?? '').trim();
    if (!raw) continue;
    if (f.type === 'bool') out[f.name] = raw === 'true';
    else if (f.type === 'link') out[f.name] = valueToLink(raw);
    else if (f.type === 'money') out[f.name] = /^\d[\d.,\s]*$/.test(raw) ? Number(raw.replace(/\D/g, '')) : raw;
    else if (f.type === 'number') out[f.name] = /^\d+$/.test(raw) ? Number(raw) : raw;
    else out[f.name] = raw;
  }
  return out;
}

export interface CategoryRef {
  id: string;
  title: string;
  parentId: string | null;
}

/** Danh mục theo thứ tự cây, tên con ghi kèm tên cha. */
export function categoryOptions(categories: CategoryRef[]): { id: string; label: string; root: boolean }[] {
  return categories
    .filter((c) => !c.parentId)
    .flatMap((r) => [
      { id: r.id, label: r.title, root: true },
      ...categories.filter((c) => c.parentId === r.id).map((c) => ({ id: c.id, label: `${r.title} › ${c.title}`, root: false })),
    ]);
}

type LinkTarget = { id: string; title: string };

export function contentLinkOptions({ categories, products, posts }: { categories: CategoryRef[]; products: LinkTarget[]; posts: LinkTarget[] }, t: Text): { value: string; label: string }[] {
  return [
    ...categoryOptions(categories).map((c) => ({ value: `category:${c.id}`, label: t('link.category', { name: c.label }) })),
    ...products.map((p) => ({ value: `product:${p.id}`, label: t('link.product', { name: p.title }) })),
    ...posts.map((p) => ({ value: `post:${p.id}`, label: t('link.post', { name: p.title }) })),
  ];
}
