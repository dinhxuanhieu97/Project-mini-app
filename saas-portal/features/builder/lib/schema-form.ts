/**
 * Sinh trường form của Builder từ `props` (Zod) của từng khối. Kiểu, giới hạn, giá trị mặc định, bắt buộc và
 * danh sách giá trị lấy từ schema; chỉ nhãn tiếng Việt và vài ngoại lệ khai ở đây. Thêm thuộc tính vào schema mà
 * quên nhãn thì test báo lỗi, không phải viết lại form cho từng khối. Mã thuần, có test.
 */
import { BLOCK_DEFINITIONS, type BlockType } from '@saas/schema';
import { z } from 'zod';
import type { Field, ItemsDef } from './builder';

type Json = {
  type?: string;
  format?: string;
  enum?: unknown[];
  const?: unknown;
  anyOf?: Json[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  minLength?: number;
  minItems?: number;
  maxItems?: number;
  pattern?: string;
  properties?: Record<string, Json>;
  required?: string[];
  items?: Json;
};

/** Thuộc tính mà Builder không sửa bằng form (kiểu dáng riêng, hằng số). */
const SKIP = new Set(['style']);

/** Nhãn chung theo tên thuộc tính; khối nào cần nhãn khác thì khai trong `LABELS`. */
export const PROP_LABELS: Record<string, string> = {
  title: 'Tiêu đề mục',
  hideTitle: 'Ẩn tiêu đề',
  hideSeeAll: 'Ẩn "Xem tất cả"',
  limit: 'Số mục tối đa',
  'source.limit': 'Số mục tối đa',
  'source.kind': 'Lấy sản phẩm',
  'source.categoryId': 'Danh mục',
  subtitle: 'Dòng phụ',
  description: 'Mô tả',
  icon: 'Biểu tượng',
  link: 'Bấm vào thì mở',
  hidden: 'Ẩn mục này',
  label: 'Chữ',
  autoplay: 'Tự chuyển ảnh',
  intervalMs: 'Thời gian mỗi ảnh (mili giây)',
  columns: 'Số cột',
  verified: 'Dấu đã xác thực',
  showSearch: 'Hiện ô tìm kiếm',
  searchPlaceholder: 'Chữ gợi ý trong ô tìm kiếm',
  buttonLabel: 'Chữ trên nút',
  action: 'Bấm nút thì',
  showSold: 'Hiện số đã bán',
  showRating: 'Hiện điểm đánh giá',
  iconUrl: 'Ảnh biểu tượng',
};

export interface FormOverride {
  /** Nhãn riêng của khối (đè PROP_LABELS). */
  labels?: Record<string, string>;
  /** Thuộc tính có trong schema nhưng không đưa ra form của khối này. */
  omit?: string[];
  /** Thứ tự hiện; thuộc tính không nêu theo sau theo thứ tự trong schema. */
  order?: string[];
  /** Nhãn của loại mục trong danh sách (khối có `items`). */
  itemLabel?: string;
}

/** Nhãn của giá trị trong ô chọn; thiếu thì hiện chính giá trị. */
export const OPTION_LABELS: Record<string, Record<string, string>> = {
  'source.kind': { latest: 'Mới nhất', featured: 'Nổi bật', category: 'Theo danh mục' },
  action: { follow: 'Quan tâm OA', chat: 'Chat với OA' },
};

export const FORM: Record<BlockType, FormOverride> = {
  // S101: logo lấy từ logo cửa hàng (ô riêng trong BlockEditor), không sửa trong khối.
  header: { omit: ['logoUrl'], labels: { title: 'Tên hiển thị', subtitle: 'Khẩu hiệu', verified: 'Dấu đã xác thực' } },
  banner: {},
  quick_actions: { itemLabel: 'Nút', labels: { 'items.hidden': 'Ẩn nút này', 'items.iconUrl': 'Ảnh nút' } },
  category_grid: {},
  product_grid: {},
  service_grid: { omit: ['source.kind', 'source.categoryId'] },
  promotion: {},
  cta_oa: { omit: ['logoUrl'], labels: { title: 'Tên OA' }, order: ['title', 'subtitle', 'description', 'buttonLabel', 'action'] },
  news: {},
  benefits: { itemLabel: 'Cam kết', labels: { 'items.title': 'Tiêu đề', 'items.description': 'Mô tả', 'items.iconUrl': 'Ảnh biểu tượng' } },
  partners: { itemLabel: 'Đối tác', labels: { 'items.name': 'Tên', 'items.imageUrl': 'Logo' } },
  membership: { labels: { title: 'Tiêu đề' } },
  cta: { labels: { title: 'Tiêu đề', subtitle: 'Mô tả', buttonLabel: 'Chữ trên nút', link: 'Bấm vào thì mở', imageUrl: 'Ảnh' }, order: ['title', 'subtitle', 'buttonLabel', 'link', 'imageUrl'] },
};

const textFieldMax = 120;

function field(key: string, j: Json, required: boolean, label: (k: string) => string): Field | undefined {
  const base = { key, label: label(key) };
  // Bắt buộc ở form = phải có chữ (minLength), không chỉ là khóa có mặt.
  const mustHaveText = required && (j.minLength ?? 0) > 0;
  if (key.endsWith('categoryId')) return { ...base, type: 'category', showWhen: [key.replace(/categoryId$/, 'kind'), 'category'] };
  if (key === 'icon') return { ...base, type: 'icon' };
  if (key === 'link') return { ...base, type: 'link' };
  // MediaUrl: pattern ^https? (nhận cả http và https) → image picker field.
  if (j.type === 'string' && typeof j.pattern === 'string' && j.pattern.startsWith('^https?')) return { ...base, type: 'image' };
  if (j.type === 'boolean') return { ...base, type: 'bool', default: j.default === true };
  if (j.type === 'integer' || j.type === 'number') {
    return { ...base, type: 'number', min: j.minimum ?? 0, max: j.maximum ?? 100, default: typeof j.default === 'number' ? j.default : (j.minimum ?? 0) };
  }
  if (j.enum && j.type === 'string') {
    const options = j.enum.map((v) => [String(v), OPTION_LABELS[key]?.[String(v)] ?? String(v)] as [string, string]);
    return { ...base, type: 'select', options, default: typeof j.default === 'string' ? j.default : options[0]![0] };
  }
  if (j.anyOf && j.anyOf.every((x) => typeof x.const === 'number')) {
    const options = j.anyOf.map((x) => [String(x.const), String(x.const)] as [string, string]);
    return { ...base, type: 'select', numeric: true, options, default: String(j.default ?? options[0]![0]) };
  }
  if (j.type === 'string') {
    const max = j.maxLength ?? textFieldMax;
    return max > textFieldMax ? { ...base, type: 'textarea', required: mustHaveText, max } : { ...base, type: 'text', required: mustHaveText, max };
  }
  return undefined;
}

function walk(props: Record<string, Json>, required: string[], prefix: string, label: (k: string) => string, omit: Set<string>, out: Field[]) {
  for (const [name, j] of Object.entries(props)) {
    const key = prefix + name;
    if (SKIP.has(name) || omit.has(key) || j.const !== undefined) continue;
    if (j.type === 'object' && j.properties) {
      walk(j.properties, j.required ?? [], `${key}.`, label, omit, out);
      continue;
    }
    if (j.type === 'array') continue; // `items` có bộ vẽ riêng
    const f = field(key, j, required.includes(name), label);
    if (f) out.push(f);
  }
}

export interface DerivedForm {
  fields: Field[];
  items?: Omit<ItemsDef, 'create'>;
}

const jsonOf = (type: BlockType): Json => z.toJSONSchema(BLOCK_DEFINITIONS[type].props, { io: 'input', unrepresentable: 'any' }) as Json;

export function deriveForm(type: BlockType): DerivedForm {
  const o = FORM[type];
  const json = jsonOf(type);
  const label = (k: string) => o.labels?.[k] ?? PROP_LABELS[k] ?? k;
  const fields: Field[] = [];
  walk(json.properties ?? {}, json.required ?? [], '', label, new Set(o.omit), fields);
  if (o.order) {
    const rank = (k: string) => (o.order!.includes(k) ? o.order!.indexOf(k) : o.order!.length);
    fields.sort((a, b) => rank(a.key) - rank(b.key));
  }
  const arr = json.properties?.items;
  if (arr?.type !== 'array' || !arr.items?.properties) return { fields };
  const itemFields: Field[] = [];
  walk(arr.items.properties, arr.items.required ?? [], '', (k) => o.labels?.[`items.${k}`] ?? PROP_LABELS[k] ?? k, new Set(), itemFields);
  return { fields, items: { label: o.itemLabel ?? 'Mục', max: arr.maxItems ?? 20, fields: itemFields } };
}
