/** Định nghĩa form cho từng loại nội dung và chuyển đổi form ⇄ dữ liệu API. Mã thuần, có test. */
import { SYSTEM_PAGES, type ContentKind, type Link, type SystemPage } from '@saas/schema';

export interface Field {
  name: string;
  label: string;
  type: 'text' | 'money' | 'number' | 'date' | 'link' | 'textarea' | 'bool';
  required?: boolean;
  max?: number;
  hint?: string;
}

export interface KindDef {
  title: string;
  titleLabel: string;
  addLabel: string;
  empty: string;
  /** Nhãn ô chọn danh mục (chỉ danh mục và sản phẩm). */
  parent?: { label: string; none: string };
  gallery?: boolean;
  fields: Field[];
}

export const KINDS: Record<ContentKind, KindDef> = {
  banner: {
    title: 'Banner',
    addLabel: 'Thêm banner',
    empty: 'Chưa có banner.',
    titleLabel: 'Tiêu đề',
    fields: [
      { name: 'subtitle', label: 'Dòng phụ', type: 'text', max: 120 },
      { name: 'link', label: 'Bấm vào thì mở', type: 'link' },
    ],
  },
  service: {
    title: 'Dịch vụ',
    addLabel: 'Thêm dịch vụ',
    empty: 'Chưa có dịch vụ.',
    titleLabel: 'Tên dịch vụ',
    fields: [
      { name: 'price', label: 'Giá bán (đ)', type: 'money', required: true },
      { name: 'originalPrice', label: 'Giá gốc (đ)', type: 'money', hint: 'Để trống nếu không giảm giá' },
      { name: 'sessions', label: 'Số buổi', type: 'number' },
      { name: 'durationMin', label: 'Thời lượng (phút)', type: 'number' },
    ],
  },
  promotion: {
    title: 'Ưu đãi',
    addLabel: 'Thêm ưu đãi',
    empty: 'Chưa có ưu đãi.',
    titleLabel: 'Tên ưu đãi',
    fields: [
      { name: 'label', label: 'Dòng dẫn', type: 'text', max: 120, hint: 'Ví dụ: Giảm đến' },
      { name: 'highlight', label: 'Nội dung nổi bật', type: 'text', required: true, max: 30, hint: 'Ví dụ: 30%' },
      { name: 'note', label: 'Ghi chú', type: 'text', max: 120 },
      { name: 'ctaLabel', label: 'Chữ trên nút', type: 'text', required: true, max: 20 },
      { name: 'link', label: 'Nút mở', type: 'link', required: true },
    ],
  },
  post: {
    title: 'Tin tức',
    addLabel: 'Viết bài mới',
    empty: 'Chưa có bài viết.',
    titleLabel: 'Tiêu đề bài',
    fields: [
      { name: 'tag', label: 'Nhãn', type: 'text', max: 30 },
      { name: 'publishedAt', label: 'Ngày đăng', type: 'date', required: true },
      { name: 'body', label: 'Nội dung', type: 'textarea', max: 20000 },
    ],
  },
  branch: {
    title: 'Chi nhánh',
    addLabel: 'Thêm chi nhánh',
    empty: 'Chưa có chi nhánh. Thêm địa chỉ để khách biết nơi đến.',
    titleLabel: 'Tên chi nhánh',
    fields: [
      { name: 'address', label: 'Địa chỉ', type: 'text', required: true, max: 120 },
      { name: 'phone', label: 'Số điện thoại', type: 'text', max: 20 },
      { name: 'hours', label: 'Giờ mở cửa', type: 'text', max: 120, hint: 'Ví dụ: 9:00–20:00' },
    ],
  },
  category: {
    title: 'Danh mục',
    titleLabel: 'Tên danh mục',
    addLabel: 'Thêm danh mục',
    empty: 'Chưa có danh mục. Tạo danh mục để khách tìm sản phẩm nhanh hơn.',
    parent: { label: 'Nằm trong danh mục', none: 'Không (danh mục chính)' },
    fields: [],
  },
  product: {
    title: 'Sản phẩm',
    titleLabel: 'Tên sản phẩm',
    addLabel: 'Thêm sản phẩm',
    empty: 'Chưa có sản phẩm. Thêm sản phẩm đầu tiên để khách thấy trong Mini App.',
    parent: { label: 'Danh mục', none: 'Chưa phân loại' },
    gallery: true,
    fields: [
      { name: 'price', label: 'Giá bán (đ)', type: 'money', required: true },
      { name: 'originalPrice', label: 'Giá gốc (đ)', type: 'money', hint: 'Để trống nếu không giảm giá' },
      { name: 'unit', label: 'Quy cách', type: 'text', max: 30, hint: 'Ví dụ: Chai 30ml' },
      { name: 'featured', label: 'Sản phẩm nổi bật', type: 'bool' },
      { name: 'description', label: 'Mô tả sản phẩm', type: 'textarea', max: 5000 },
    ],
  },
};

/** Tên ô trên form của một loại nội dung, để báo lỗi đúng chữ chủ shop đang thấy. */
export function fieldLabels(kind: ContentKind): Record<string, string> {
  const def = KINDS[kind];
  return {
    title: def.titleLabel,
    ...(def.parent ? { parentId: def.parent.label } : {}),
    ...Object.fromEntries(def.fields.map((f) => [f.name, f.label])),
    ...(kind === 'product' ? { variants: 'Biến thể' } : {}),
  };
}

export const PAGE_LABELS: Record<SystemPage, string> = {
  home: 'Trang chủ',
  products: 'Sản phẩm',
  services: 'Dịch vụ',
  news: 'Tin tức',
  cart: 'Giỏ hàng',
  account: 'Cá nhân',
  promotions: 'Ưu đãi',
  branches: 'Chi nhánh',
  orders: 'Đơn hàng',
  about: 'Giới thiệu',
  feedback: 'Phản ánh',
  lookup: 'Tra cứu hồ sơ',
};

export const LINK_OPTIONS: { value: string; label: string }[] = [
  ...SYSTEM_PAGES.map((p) => ({ value: `page:${p}`, label: `Trang ${PAGE_LABELS[p]}` })),
  { value: 'follow_oa', label: 'Quan tâm Zalo OA' },
  { value: 'chat_oa', label: 'Chat với Zalo OA' },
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
    KINDS[kind].fields.map((f) => [f.name, f.type === 'link' ? linkToValue(data[f.name] as Link | undefined) : String(data[f.name] ?? '')]),
  );
}

/** Ô trống thì bỏ trường. Số tiền cho phép gõ dấu chấm/phẩy ngăn cách. Máy chủ vẫn kiểm lại. */
export function toData(kind: ContentKind, form: FormValues): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of KINDS[kind].fields) {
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

export function contentLinkOptions(categories: CategoryRef[], products: { id: string; title: string }[]): { value: string; label: string }[] {
  return [
    ...categoryOptions(categories).map((c) => ({ value: `category:${c.id}`, label: `Danh mục: ${c.label}` })),
    ...products.map((p) => ({ value: `product:${p.id}`, label: `Sản phẩm: ${p.title}` })),
  ];
}
