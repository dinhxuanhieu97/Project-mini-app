/** Logic soạn bản nháp App Config cho Builder. Mã thuần (không React), có test. */
import {
  BLOCK_DEFINITIONS,
  BLOCK_TYPES,
  RUNTIME_CAPABILITIES,
  isBlockType,
  validateAppConfig,
  type AppConfig,
  type BlockType,
  type RawBlock, SYSTEM_PAGES, type SystemPage } from '@saas/schema';
import { z } from 'zod';
import type { T } from '../../../lib/i18n/messages';
import { PAGE_NAMES } from './page-names';
import { deriveForm } from './schema-form';
import { issueText, schemaText } from './schema-text';
import { CREATE } from './shop-text';

type Text = T<'builder'>;

// Thông báo lỗi kiểm tra ở trình duyệt mặc định bằng tiếng Việt; ngôn ngữ khác xem `validate`.
z.config(z.locales.vi());

export const RUNTIME_VERSION = 1;
export const MAX_BLOCKS = 50;

export type Props = Record<string, unknown>;

export type Field =
  | { key: string; label: string; type: 'text' | 'textarea'; required?: boolean; max?: number; example?: string }
  | { key: string; label: string; type: 'bool'; default: boolean }
  | { key: string; label: string; type: 'number'; min: number; max: number; default: number }
  | { key: string; label: string; type: 'select'; options: [value: string, label: string][]; default: string; numeric?: boolean }
  | { key: string; label: string; type: 'icon' }
  | { key: string; label: string; type: 'link' }
  | { key: string; label: string; type: 'image' }
  | { key: string; label: string; type: 'category'; showWhen: [key: string, value: string] };

export interface ItemsDef {
  label: string;
  addLabel: string;
  max: number;
  fields: Field[];
  create: () => Props;
}

export interface BlockMeta {
  label: string;
  fields: Field[];
  items?: ItemsDef;
}

/** Tên khối và các ô nhập của một loại khối. Ô nhập sinh từ `props` (xem `schema-form.ts`). */
export function blockMeta(type: BlockType, t: Text): BlockMeta {
  const form = deriveForm(type, t);
  const createItem = CREATE[type].createItem;
  return {
    label: t(`block.${type}`),
    fields: form.fields,
    ...(form.items && createItem ? { items: { ...form.items, create: createItem } } : {}),
  };
}

/** Tên khối; loại khối không còn hỗ trợ thì hiện mã. */
export const blockName = (type: string, t: Text) => (isBlockType(type) ? t(`block.${type}`) : type);

/** Tên kiểu hiển thị; kiểu chưa đặt tên thì hiện mã. */
export function variantLabel(variant: string, t: Text): string {
  const key = `variant.${variant}` as 'variant.grid';
  return t.has(key) ? t(key) : variant;
}

export const addableTypes = (): BlockType[] => BLOCK_TYPES.filter((t) => RUNTIME_CAPABILITIES[RUNTIME_VERSION]!.blocks.includes(t));

export function newBlock(type: BlockType, existing: RawBlock[], shopName: string, variant?: string): RawBlock {
  const ids = new Set(existing.map((b) => b.id));
  return {
    id: uniqueId(type, ids),
    type,
    variant: (BLOCK_DEFINITIONS[type].variants as readonly string[]).find((v) => v === variant) ?? BLOCK_DEFINITIONS[type].variants[0]!,
    hidden: false,
    props: CREATE[type].create(shopName.slice(0, 120)),
  };
}

function uniqueId(base: string, taken: Set<string>): string {
  const stem = base.slice(0, 56);
  let n = 1;
  while (taken.has(`${stem}-${n}`)) n++;
  return `${stem}-${n}`;
}

export function move<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/**
 * Kéo thả: đưa phần tử `activeId` tới chỗ của `overId` (S29).
 * Đang khóa (lưu/phát hành), id lạ hoặc thả tại chỗ thì giữ nguyên danh sách.
 */
export function reorderById<T extends { id: string }>(list: T[], activeId: string, overId: string | null | undefined, locked = false): T[] {
  if (locked || !overId || activeId === overId) return list;
  return move(list, list.findIndex((b) => b.id === activeId), list.findIndex((b) => b.id === overId));
}

export const withBlocks = (config: AppConfig, blocks: RawBlock[]): AppConfig => ({
  ...config,
  pages: { ...config.pages, home: { ...config.pages.home, blocks } },
});

export function duplicateBlock(blocks: RawBlock[], id: string): RawBlock[] {
  const i = blocks.findIndex((b) => b.id === id);
  if (i < 0 || blocks.length >= MAX_BLOCKS) return blocks;
  const src = blocks[i]!;
  const copy = { ...structuredClone(src), id: uniqueId(src.type, new Set(blocks.map((b) => b.id))) };
  return [...blocks.slice(0, i + 1), copy, ...blocks.slice(i + 1)];
}

export function getProp(props: Props, key: string): unknown {
  return key.split('.').reduce<unknown>((v, k) => (v as Props | undefined)?.[k], props);
}

/** Đặt thuộc tính theo đường dẫn "a" hoặc "a.b". undefined = xóa (máy chủ điền mặc định). */
export function setProp(props: Props, key: string, value: unknown): Props {
  const [head, ...rest] = key.split('.') as [string, ...string[]];
  const next = { ...props };
  if (rest.length) {
    const child = setProp((props[head] as Props | undefined) ?? {}, rest.join('.'), value);
    if (Object.keys(child).length) next[head] = child;
    else delete next[head];
  } else if (value === undefined) delete next[head];
  else next[head] = value;
  return next;
}

/** Giá trị người dùng gõ → giá trị lưu. Ô tùy chọn để trống thì bỏ thuộc tính. */
export function fieldValue(field: Field, raw: string | boolean): unknown {
  if (typeof raw === 'boolean') return raw;
  if (field.type === 'number') return raw.trim() === '' ? undefined : Number(raw);
  if (field.type === 'select' && field.numeric) return Number(raw);
  if (raw === '') return (field.type === 'text' && field.required) ? '' : undefined;
  return raw;
}

export interface Checked {
  /** Config để vẽ xem trước: bỏ các khối đang lỗi. null nếu phần chung (màu, điều hướng) lỗi. */
  preview: AppConfig | null;
  blockErrors: Record<string, string[]>;
  otherErrors: string[];
  ok: boolean;
}

/** Kiểm cấu hình; câu lỗi do Zod sinh theo ngôn ngữ của Portal. Cài đặt của Zod là chung cả trang nên trả lại ngay. */
function validate(config: AppConfig, t: Text) {
  const input = structuredClone(config);
  const { localeError } = z.config();
  z.config({ localeError: (issue) => issueText(issue, t) });
  try {
    return validateAppConfig(input, { runtimeVersion: RUNTIME_VERSION });
  } finally {
    z.config({ localeError });
  }
}

/** Chỉ cần bản vẽ xem trước, không cần câu lỗi. */
export function previewConfig(config: AppConfig): AppConfig | null {
  const check = (c: AppConfig) => validateAppConfig(structuredClone(c), { runtimeVersion: RUNTIME_VERSION });
  const r = check(config);
  if (r.ok) return r.config;
  const blocks = config.pages.home.blocks;
  const bad = new Set(r.issues.map(({ path: [a, b, c, idx] }) => (a === 'pages' && b === 'home' && c === 'blocks' ? blocks[Number(idx)]?.id : undefined)));
  const rest = check(withBlocks(config, blocks.filter((x) => !bad.has(x.id))));
  return rest.ok ? rest.config : null;
}

export function checkConfig(config: AppConfig, t: Text): Checked {
  const r = validate(config, t);
  if (r.ok) return { preview: r.config, blockErrors: {}, otherErrors: [], ok: true };
  const blocks = config.pages.home.blocks;
  const blockErrors: Record<string, string[]> = {};
  const otherErrors: string[] = [];
  for (const issue of r.issues) {
    const [a, b, c, idx, ...rest] = issue.path;
    const message = schemaText(issue.message, t);
    const block = a === 'pages' && b === 'home' && c === 'blocks' && typeof idx === 'number' ? blocks[idx] : undefined;
    if (block) (blockErrors[block.id] ??= []).push(t('check.at', { where: describePath(block, rest, t), message }));
    else otherErrors.push(t('check.at', { where: describeGeneral(issue.path, t), message }));
  }
  return { preview: previewConfig(config), blockErrors, otherErrors, ok: false };
}

/** Phần của `style` có nhãn riêng trong khung sửa khối. */
const LOOK_KEYS = ['titleColor', 'accentColor', 'background', 'backgroundTo', 'backgroundImage', 'radius', 'margin', 'padding', 'shadow'] as const;

function describePath(block: RawBlock, path: (string | number)[], t: Text): string {
  const meta = isBlockType(block.type) ? blockMeta(block.type, t) : undefined;
  const p = path[0] === 'props' ? path.slice(1) : path;
  if (p[0] === 'items' && typeof p[1] === 'number') {
    const f = meta?.items?.fields.find((x) => x.key === p[2]);
    const at = { item: meta?.items?.label ?? t('check.item'), n: p[1] + 1 };
    return f ? t('check.itemField', { ...at, field: f.label }) : t('editor.itemNth', at);
  }
  const key = p.join('.');
  if (key === 'variant') return t('editor.variant');
  if (key === 'items') return meta?.items?.label ?? t('check.block');
  if (p[0] === 'style') {
    const look = LOOK_KEYS.find((k) => k === p[1]);
    return look ? t(`editor.${look}`) : t('editor.look');
  }
  // Lỗi có thể nằm sâu hơn hoặc nông hơn ô trong form (`link.kind`, `source`); không bao giờ hiện tên thuộc tính.
  const near = meta?.fields.find((x) => x.key === key) ?? meta?.fields.find((x) => key && (key.startsWith(`${x.key}.`) || x.key.startsWith(`${key}.`)));
  return near?.label ?? t('check.block');
}

function describeGeneral(path: (string | number)[], t: Text): string {
  if (path[0] === 'navigation') return typeof path[2] === 'number' ? t('check.navItem', { n: path[2] + 1 }) : t('check.nav');
  if (path[0] === 'theme') return t('check.theme');
  if (path.join('.') === 'pages.home.blocks') return t('check.homeBlocks');
  return t('check.config');
}

export const sameConfig = (a: AppConfig, b: AppConfig) => stable(a) === stable(b);

export function stable(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );
}

/** Mã của thẻ "Thanh menu" trong danh sách khối (S181). Không phải khối trang chủ: dữ liệu ở `config.navigation`. */
export const NAV_BLOCK_ID = '__nav';

export function navSummary(nav: AppConfig['navigation'], t: Text): string {
  return t('nav.summary', { n: nav.items.length, items: nav.items.map((i) => i.label).join(', ') });
}

type NavStyle = NonNullable<AppConfig['navigation']['style']>;

type NavLook<K extends string> = { key: K; style: (primary: string) => NavStyle };

/** Hai nhóm thông số độc lập, nên kiểu nào cũng ghép được với màu nào (S401). */
const SHAPE_KEYS = ['shape', 'radius', 'margin', 'shadow', 'border', 'activeRadius'] as const;
const COLOR_KEYS = ['background', 'color', 'activeColor', 'activeBackground'] as const;

/** Kiểu dáng thanh menu (tên ở `nav.shape`): chủ shop chọn bằng mắt, không phải hiểu từng thông số. */
export const NAV_SHAPES: NavLook<'default' | 'floating' | 'underline' | 'solid' | 'pill' | 'raised' | 'notch'>[] = [
  { key: 'default', style: () => ({}) },
  { key: 'underline', style: () => ({ shape: 'underline' }) },
  { key: 'solid', style: () => ({ shape: 'solid' }) },
  { key: 'pill', style: () => ({ shape: 'pill', radius: 28, margin: 10, shadow: 'md', border: false }) },
  { key: 'raised', style: () => ({ shape: 'raised' }) },
  { key: 'notch', style: () => ({ shape: 'notch' }) },
  { key: 'floating', style: () => ({ radius: 24, margin: 10, shadow: 'md', border: false, activeRadius: 24 }) },
];

/** Màu thanh menu (tên ở `nav.tone`). */
export const NAV_TONES: NavLook<'light' | 'brand' | 'dark'>[] = [
  { key: 'light', style: () => ({}) },
  { key: 'brand', style: (primary) => ({ background: primary, color: '#f8fafc', activeColor: '#ffffff', activeBackground: '#00000033' }) },
  { key: 'dark', style: () => ({ background: '#0f172a', color: '#94a3b8', activeColor: '#ffffff', activeBackground: '#334155' }) },
];

const pick = (style: NavStyle | undefined, keys: readonly (keyof NavStyle)[]) => JSON.stringify(keys.map((k) => style?.[k] ?? null));

/** `null` là đã chỉnh tay, không trùng lựa chọn nào. */
export const navShapeOf = (style: NavStyle | undefined) => NAV_SHAPES.find((p) => pick(p.style(''), SHAPE_KEYS) === pick(style, SHAPE_KEYS))?.key ?? null;
export const navToneOf = (style: NavStyle | undefined, primary: string) => NAV_TONES.find((p) => pick(p.style(primary), COLOR_KEYS) === pick(style, COLOR_KEYS))?.key ?? null;

const replaceKeys = (style: NavStyle | undefined, keys: readonly (keyof NavStyle)[], next: NavStyle) =>
  patchNavStyle(style, { ...Object.fromEntries(keys.map((k) => [k, undefined])), ...next });

export const withNavShape = (style: NavStyle | undefined, next: NavStyle) => replaceKeys(style, SHAPE_KEYS, next);
export const withNavTone = (style: NavStyle | undefined, next: NavStyle) => replaceKeys(style, COLOR_KEYS, next);

/** Zalo duyệt Mini App với thanh menu tối đa 4 mục (S508). Bản web vẫn nhận 5 nên chỉ nhắc, không chặn. */
export const ZALO_MAX_TABS = 4;

/** Thêm mục cho trang đầu tiên chưa có trên thanh; `null` là đã đủ 5 mục hoặc hết trang. */
export function addNavItem(nav: AppConfig['navigation']): AppConfig['navigation'] | null {
  const page = SYSTEM_PAGES.find((p) => !nav.items.some((i) => i.page === p));
  if (!page || nav.items.length >= 5) return null;
  return { ...nav, items: [...nav.items, { page, label: PAGE_NAMES[page] }] };
}

/** Đổi vài giá trị; `undefined` là về mặc định, hết giá trị thì gỡ hẳn `style`. */
export function patchNavStyle(style: NavStyle | undefined, patch: Partial<NavStyle>): NavStyle | undefined {
  const next = Object.fromEntries(Object.entries({ ...style, ...patch }).filter(([, v]) => v !== undefined));
  return Object.keys(next).length ? (next as NavStyle) : undefined;
}

/** Giỏ hàng và đơn hàng phụ thuộc máy của khách nên khung xem trước không vẽ được. */
const DEVICE_PAGES: SystemPage[] = ['cart', 'orders'];

export const canPreview = (page: SystemPage) => !DEVICE_PAGES.includes(page);

/** Trang xem trước: theo thứ tự trên thanh menu, rồi tới các trang còn lại. */
export function previewPages(nav: AppConfig['navigation']): SystemPage[] {
  return [...new Set<SystemPage>(['home', ...nav.items.map((i) => i.page), ...SYSTEM_PAGES])].filter(canPreview);
}

