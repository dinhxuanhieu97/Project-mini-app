/**
 * Sinh trường form của Builder từ `props` (Zod) của từng khối. Kiểu, giới hạn, giá trị mặc định, bắt buộc và
 * danh sách giá trị lấy từ schema; ở đây chỉ khai vài ngoại lệ. Nhãn nằm ở `messages/<ngôn ngữ>/builder.json`: `prop` là nhãn
 * chung theo tên thuộc tính, `form.<khối>` là nhãn riêng của khối, `option` là tên giá trị trong ô chọn. Thêm thuộc tính vào
 * schema mà quên nhãn thì test báo lỗi, không phải viết lại form cho từng khối. Mã thuần, có test.
 */
import { BLOCK_DEFINITIONS, type BlockType } from '@saas/schema';
import { z } from 'zod';
import type { T } from '../../../lib/i18n/messages';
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

export interface FormOverride {
  /** Thuộc tính có trong schema nhưng không đưa ra form của khối này. */
  omit?: string[];
  /** Thứ tự hiện; thuộc tính không nêu theo sau theo thứ tự trong schema. */
  order?: string[];
}

export const FORM: Partial<Record<BlockType, FormOverride>> = {
  // S101: logo lấy từ logo cửa hàng (ô riêng trong BlockEditor), không sửa trong khối.
  header: { omit: ['logoUrl'] },
  service_grid: { omit: ['source.kind', 'source.categoryId'] },
  cta_oa: { omit: ['logoUrl'], order: ['title', 'subtitle', 'description', 'buttonLabel', 'action'] },
  cta: { order: ['title', 'subtitle', 'buttonLabel', 'link', 'imageUrl'] },
};

type Text = T<'builder'>;

/** Câu ở khóa đầu tiên có trong bộ chữ; không có khóa nào thì `undefined`. */
const firstOf = (t: Text, ...keys: string[]) => {
  const key = keys.find((k) => t.has(k as 'title'));
  return key && t(key as 'title');
};

const textFieldMax = 120;

function field(key: string, j: Json, required: boolean, label: (k: string) => string, t: Text): Field | undefined {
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
    const options = j.enum.map((v) => [String(v), firstOf(t, `option.${key}.${String(v)}`) ?? String(v)] as [string, string]);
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

function walk(props: Record<string, Json>, required: string[], prefix: string, label: (k: string) => string, omit: Set<string>, out: Field[], t: Text) {
  for (const [name, j] of Object.entries(props)) {
    const key = prefix + name;
    if (SKIP.has(name) || omit.has(key) || j.const !== undefined) continue;
    if (j.type === 'object' && j.properties) {
      walk(j.properties, j.required ?? [], `${key}.`, label, omit, out, t);
      continue;
    }
    if (j.type === 'array') continue; // `items` có bộ vẽ riêng
    const f = field(key, j, required.includes(name), label, t);
    if (f) out.push(f);
  }
}

export interface DerivedForm {
  fields: Field[];
  items?: Omit<ItemsDef, 'create'>;
}

/** Ví dụ mờ cho ô gõ chữ: câu riêng của khối trước, câu chung theo tên thuộc tính sau. */
function addExamples(type: BlockType, prefix: string, fields: Field[], t: Text) {
  for (const f of fields) {
    if (f.type !== 'text' && f.type !== 'textarea') continue;
    const example = firstOf(t, `example.${type}.${prefix}${f.key}`, `example.prop.${f.key}`);
    if (example) f.example = example;
  }
}

const shapes = new Map<BlockType, Json>();
/** Schema không đổi lúc chạy nên mỗi loại khối chỉ đọc một lần. */
function jsonOf(type: BlockType): Json {
  let json = shapes.get(type);
  if (!json) shapes.set(type, (json = z.toJSONSchema(BLOCK_DEFINITIONS[type].props, { io: 'input', unrepresentable: 'any' }) as Json));
  return json;
}

export function deriveForm(type: BlockType, t: Text): DerivedForm {
  const o = FORM[type] ?? {};
  const json = jsonOf(type);
  const label = (k: string) => firstOf(t, `form.${type}.fields.${k}`, `prop.${k}`) ?? k;
  const fields: Field[] = [];
  walk(json.properties ?? {}, json.required ?? [], '', label, new Set(o.omit), fields, t);
  addExamples(type, '', fields, t);
  if (o.order) {
    const rank = (k: string) => (o.order!.includes(k) ? o.order!.indexOf(k) : o.order!.length);
    fields.sort((a, b) => rank(a.key) - rank(b.key));
  }
  const arr = json.properties?.items;
  if (arr?.type !== 'array' || !arr.items?.properties) return { fields };
  const itemFields: Field[] = [];
  walk(arr.items.properties, arr.items.required ?? [], '', (k) => firstOf(t, `form.${type}.items.${k}`, `prop.${k}`) ?? k, new Set(), itemFields, t);
  addExamples(type, 'items.', itemFields, t);
  return {
    fields,
    items: {
      label: firstOf(t, `form.${type}.item`) ?? t('check.item'),
      addLabel: firstOf(t, `form.${type}.add`) ?? t('nav.add'),
      max: arr.maxItems ?? 20,
      fields: itemFields,
    },
  };
}
