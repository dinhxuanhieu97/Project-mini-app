/** Logic soạn bản nháp App Config cho Builder. Mã thuần (không React), có test. */
import {
  BLOCK_DEFINITIONS,
  BLOCK_TYPES,
  RUNTIME_CAPABILITIES,
  isBlockType,
  validateAppConfig,
  type AppConfig,
  type BlockType,
  type BuiltinIcon,
  type RawBlock, SYSTEM_PAGES, type SystemPage } from '@saas/schema';
import { z } from 'zod';
import { deriveForm } from './schema-form';

// Thông báo lỗi kiểm tra ở trình duyệt hiện bằng tiếng Việt.
z.config(z.locales.vi());

export const RUNTIME_VERSION = 1;
export const MAX_BLOCKS = 50;

export type Props = Record<string, unknown>;

export type Field =
  | { key: string; label: string; type: 'text' | 'textarea'; required?: boolean; max?: number }
  | { key: string; label: string; type: 'bool'; default: boolean }
  | { key: string; label: string; type: 'number'; min: number; max: number; default: number }
  | { key: string; label: string; type: 'select'; options: [value: string, label: string][]; default: string; numeric?: boolean }
  | { key: string; label: string; type: 'icon' }
  | { key: string; label: string; type: 'link' }
  | { key: string; label: string; type: 'image' }
  | { key: string; label: string; type: 'category'; showWhen: [key: string, value: string] };

export interface ItemsDef {
  label: string;
  max: number;
  fields: Field[];
  create: () => Props;
}

export interface BlockMeta {
  label: string;
  fields: Field[];
  items?: ItemsDef;
  create: (shopName: string) => Props;
}

const latest = { kind: 'latest', limit: 8 };

/** Phần không suy ra được từ schema: tên khối và giá trị khi tạo mới. Trường form sinh từ `props` (xem `schema-form.ts`). */
const CREATE: Record<BlockType, { label: string; create: (shop: string) => Props; createItem?: () => Props }> = {
  header: { label: 'Đầu trang', create: (shop) => ({ title: shop }) },
  banner: { label: 'Banner', create: () => ({}) },
  quick_actions: {
    label: 'Thao tác nhanh',
    createItem: () => ({ label: 'Nút mới', icon: 'star', link: { kind: 'page', page: 'services' } }),
    create: () => ({ items: [{ label: 'Đặt lịch', icon: 'calendar', link: { kind: 'page', page: 'services' } }] }),
  },
  category_grid: { label: 'Danh mục', create: () => ({ title: 'Danh mục' }) },
  product_grid: { label: 'Sản phẩm', create: () => ({ title: 'Sản phẩm', source: { ...latest } }) },
  service_grid: { label: 'Dịch vụ', create: () => ({ title: 'Dịch vụ', source: { ...latest } }) },
  promotion: { label: 'Ưu đãi', create: () => ({ title: 'Ưu đãi' }) },
  cta_oa: { label: 'Kêu gọi quan tâm OA', create: (shop) => ({ title: shop, buttonLabel: 'Quan tâm' }) },
  news: { label: 'Tin tức', create: () => ({ title: 'Tin tức' }) },
  benefits: {
    label: 'Cam kết',
    createItem: () => ({ title: 'Cam kết mới', icon: 'shield' }),
    create: () => ({ items: [{ title: 'Chính hãng', icon: 'shield' }] }),
  },
  partners: {
    label: 'Đối tác',
    createItem: () => ({ name: 'Đối tác mới' }),
    create: () => ({ title: 'Đối tác', items: [{ name: 'Đối tác 1' }] }),
  },
  membership: { label: 'Thẻ thành viên', create: () => ({}) },
  cta: { label: 'Kêu gọi hành động', create: () => ({ title: 'Đặt lịch hôm nay', subtitle: 'Chọn giờ phù hợp với bạn', buttonLabel: 'Đặt lịch', link: { kind: 'page', page: 'services' } }) },
};

/** Mỗi loại khối một mục: thêm loại khối mới mà quên khai báo ở đây thì TypeScript báo lỗi. */
export const BLOCK_META = Object.fromEntries(
  BLOCK_TYPES.map((t) => {
    const form = deriveForm(t);
    const c = CREATE[t];
    const meta: BlockMeta = {
      label: c.label,
      fields: form.fields,
      create: c.create,
      ...(form.items && c.createItem ? { items: { ...form.items, create: c.createItem } } : {}),
    };
    return [t, meta];
  }),
) as Record<BlockType, BlockMeta>;

export const VARIANT_LABELS: Record<string, string> = {
  feature: 'Mục đầu nổi bật',
  'image-cards': 'Ảnh phủ tên danh mục',
  'grid-3': 'Ba sản phẩm mỗi hàng',
  ticket: 'Vé ưu đãi',
  compact: 'Thẻ gọn một dòng',
  h1: 'Kiểu 1 (nền sáng)',
  h2: 'Kiểu 2 (nền màu)',
  h3: 'Kiểu 3',
  h4: 'Kiểu 4 (nền màu)',
  h5: 'Kiểu 5',
  '16:9': 'Tỉ lệ 16:9',
  '2:3': 'Tỉ lệ 2:3',
  '1:1': 'Vuông',
  '3:1': 'Dải ngang 3:1',
  '16:9-peek': '16:9, lộ ảnh kế',
  'icon-square': 'Biểu tượng ô vuông',
  'icon-circle': 'Biểu tượng tròn',
  'icon-plain': 'Biểu tượng không nền',
  'image-labeled': 'Ảnh có chữ',
  'card-horizontal': 'Thẻ ngang',
  grid: 'Lưới',
  scroll: 'Cuộn ngang',
  chips: 'Nhãn',
  'grid-2': 'Lưới 2 cột',
  list: 'Danh sách',
  cards: 'Thẻ',
  vouchers: 'Phiếu giảm giá',
  banner: 'Dải màu',
  card: 'Thẻ',
  follow: 'Nút quan tâm',
  chat: 'Nút chat',
  row: 'Một hàng',
};

export const ICON_LABELS: Record<BuiltinIcon, string> = {
  home: 'Nhà', grid: 'Lưới', chat: 'Bong bóng chat', cart: 'Giỏ hàng', user: 'Người dùng', sparkle: 'Lấp lánh',
  drop: 'Giọt nước', hand: 'Bàn tay', leaf: 'Chiếc lá', zap: 'Tia sét', message: 'Tin nhắn', calendar: 'Lịch',
  clipboard: 'Phiếu', gift: 'Quà', tag: 'Nhãn giá', star: 'Ngôi sao', shield: 'Khiên', award: 'Huy chương',
  headset: 'Tai nghe', pin: 'Ghim bản đồ', news: 'Tờ tin', percent: 'Phần trăm', bag: 'Túi mua sắm',
  crown: 'Vương miện', clock: 'Đồng hồ', heart: 'Trái tim', search: 'Kính lúp',
};

export const addableTypes = (): BlockType[] => BLOCK_TYPES.filter((t) => RUNTIME_CAPABILITIES[RUNTIME_VERSION]!.blocks.includes(t));

export function newBlock(type: BlockType, existing: RawBlock[], shopName: string, variant?: string): RawBlock {
  const ids = new Set(existing.map((b) => b.id));
  return {
    id: uniqueId(type, ids),
    type,
    variant: (BLOCK_DEFINITIONS[type].variants as readonly string[]).find((v) => v === variant) ?? BLOCK_DEFINITIONS[type].variants[0]!,
    hidden: false,
    props: BLOCK_META[type].create(shopName.slice(0, 120)),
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

export function checkConfig(config: AppConfig): Checked {
  const r = validateAppConfig(structuredClone(config), { runtimeVersion: RUNTIME_VERSION });
  if (r.ok) return { preview: r.config, blockErrors: {}, otherErrors: [], ok: true };
  const blocks = config.pages.home.blocks;
  const blockErrors: Record<string, string[]> = {};
  const otherErrors: string[] = [];
  for (const issue of r.issues) {
    const [a, b, c, idx, ...rest] = issue.path;
    const block = a === 'pages' && b === 'home' && c === 'blocks' && typeof idx === 'number' ? blocks[idx] : undefined;
    if (block) (blockErrors[block.id] ??= []).push(`${describePath(block, rest)}: ${issue.message}`);
    else otherErrors.push(`${describeGeneral(issue.path)}: ${issue.message}`);
  }
  const rest = validateAppConfig(
    structuredClone(withBlocks(config, blocks.filter((x) => !blockErrors[x.id]))),
    { runtimeVersion: RUNTIME_VERSION },
  );
  return { preview: rest.ok ? rest.config : null, blockErrors, otherErrors, ok: false };
}

function describePath(block: RawBlock, path: (string | number)[]): string {
  const meta = isBlockType(block.type) ? BLOCK_META[block.type] : undefined;
  const p = path[0] === 'props' ? path.slice(1) : path;
  if (p[0] === 'items' && typeof p[1] === 'number') {
    const f = meta?.items?.fields.find((x) => x.key === p[2]);
    return `${meta?.items?.label ?? 'Mục'} ${p[1] + 1}${f ? ` › ${f.label}` : ''}`;
  }
  const key = p.join('.');
  return meta?.fields.find((x) => x.key === key)?.label ?? (key || 'Khối');
}

function describeGeneral(path: (string | number)[]): string {
  if (path[0] === 'navigation') return typeof path[2] === 'number' ? `Điều hướng, mục ${path[2] + 1}` : 'Thanh điều hướng';
  if (path[0] === 'theme') return 'Giao diện chung';
  return path.join('.') || 'Cấu hình';
}

export const sameConfig = (a: AppConfig, b: AppConfig) => stable(a) === stable(b);

export function stable(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );
}

/** Mã của thẻ "Thanh menu" trong danh sách khối (S181). Không phải khối trang chủ: dữ liệu ở `config.navigation`. */
export const NAV_BLOCK_ID = '__nav';

export function navSummary(nav: AppConfig['navigation']): string {
  return `${nav.items.length} mục: ${nav.items.map((i) => i.label).join(', ')}`;
}

type NavStyle = NonNullable<AppConfig['navigation']['style']>;

/** Mẫu thanh menu: chủ shop chọn bằng mắt, không phải hiểu từng thông số. */
export const NAV_PRESETS: { key: string; label: string; style: (primary: string) => NavStyle | undefined }[] = [
  { key: 'default', label: 'Mặc định', style: () => undefined },
  { key: 'floating', label: 'Nổi bo tròn', style: () => ({ radius: 24, margin: 10, shadow: 'md', border: false, activeRadius: 24 }) },
  {
    key: 'brand',
    label: 'Nền màu thương hiệu',
    style: (primary) => ({ background: primary, color: '#f8fafc', activeColor: '#ffffff', activeBackground: '#00000033' }),
  },
  { key: 'dark', label: 'Nền tối', style: () => ({ background: '#0f172a', color: '#94a3b8', activeColor: '#ffffff', activeBackground: '#334155' }) },
];

const styleKey = (s: NavStyle | undefined) => JSON.stringify(Object.entries(s ?? {}).sort(([a], [b]) => a.localeCompare(b)));

export function navPresetOf(style: NavStyle | undefined, primary: string): string | null {
  return NAV_PRESETS.find((p) => styleKey(p.style(primary)) === styleKey(style))?.key ?? null;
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

