import { BLOCK_DEFINITIONS, BLOCK_TYPES, defaultAppConfig, validateAppConfig, type AppConfig, type RawBlock } from '@saas/schema';
import { translator } from '../../../lib/i18n/messages';
import { MAX_BLOCKS, blockMeta, variantLabel, previewConfig, checkConfig, duplicateBlock, fieldValue, getProp, move, newBlock, sameConfig, reorderById, setProp, withBlocks, NAV_BLOCK_ID, navSummary, NAV_SHAPES, NAV_TONES, addNavItem, navShapeOf, navToneOf, patchNavStyle, withNavShape, withNavTone, previewPages, canPreview } from './builder';
import { toBlockData } from './preview';

const t = translator('vi', 'builder');
const check = (config: AppConfig) => checkConfig(config, t);
const base = (): AppConfig => {
  const r = validateAppConfig(defaultAppConfig('Luna Spa'));
  if (!r.ok) throw new Error('default config');
  return r.config;
};

describe('builder', () => {
  it('khối mới của mọi loại đều hợp lệ, kể cả mục con mới', () => {
    let blocks: RawBlock[] = [];
    for (const type of BLOCK_TYPES) {
      const block = newBlock(type, blocks, 'Luna Spa');
      const items = blockMeta(type, t).items;
      if (items) (block.props.items as unknown[]).push(items.create());
      blocks = [...blocks, block];
    }
    expect(check(withBlocks(base(), blocks))).toMatchObject({ ok: true, blockErrors: {} });
  });

  it('mọi biến thể có tên tiếng Việt và mọi ô nhập trỏ tới thuộc tính schema chấp nhận', () => {
    for (const type of BLOCK_TYPES) {
      for (const v of BLOCK_DEFINITIONS[type].variants) expect(variantLabel(v, t) !== v || /^\d+:\d+$/.test(v)).toBe(true);
      let block = newBlock(type, [], 'x');
      for (const f of blockMeta(type, t).fields) {
        const sample = f.type === 'category' ? '0190a5f2-0000-7000-8000-000000000009' : f.type === 'bool' ? true : f.type === 'number' ? f.default : f.type === 'select' ? fieldValue(f, f.default) : f.type === 'image' ? 'https://example.com/img.png' : f.type === 'link' ? { kind: 'chat_oa' } : 'abc';
        block = { ...block, props: setProp(block.props, f.key, sample) };
      }
      expect(check(withBlocks(base(), [block])).blockErrors).toEqual({});
    }
  });

  it('id không trùng khi thêm và nhân bản; không vượt số khối tối đa', () => {
    const a = newBlock('banner', [], 'x');
    const b = newBlock('banner', [a], 'x');
    expect(b.id).not.toBe(a.id);
    const dup = duplicateBlock([a, b], a.id);
    expect(new Set(dup.map((x) => x.id)).size).toBe(3);
    expect(dup[1]!.type).toBe('banner');
    const full = Array.from({ length: MAX_BLOCKS }, (_, i) => ({ ...a, id: `k${i}` }));
    expect(duplicateBlock(full, 'k0')).toHaveLength(MAX_BLOCKS);
  });

  it('đổi vị trí, bỏ qua vị trí ngoài danh sách', () => {
    expect(move([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(move([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(move([1, 2, 3], 2, 3)).toEqual([1, 2, 3]);
  });

  it('đặt và xóa thuộc tính lồng nhau mà không sửa object cũ', () => {
    const props = { source: { kind: 'latest', limit: 8 } };
    const next = setProp(props, 'source.limit', 4);
    expect(getProp(next, 'source.limit')).toBe(4);
    expect(props.source.limit).toBe(8);
    expect(setProp({ style: { titleColor: '#000000' } }, 'style.titleColor', undefined)).toEqual({});
  });

  it('khối lỗi được chỉ đúng tên ô, các khối khác vẫn xem trước được', () => {
    const good = newBlock('news', [], 'x');
    const bad = newBlock('quick_actions', [good], 'x');
    (bad.props.items as { label: string }[])[0]!.label = '';
    const r = check(withBlocks(base(), [good, bad]));
    expect(r.ok).toBe(false);
    expect(r.blockErrors[bad.id]![0]).toMatch(/^Nút 1 › Chữ: /);
    expect(r.blockErrors[bad.id]![0]).not.toContain('Too small');
    expect(r.preview!.pages.home.blocks.map((x) => x.id)).toEqual([good.id]);
  });

  it('điều hướng thiếu Trang chủ là lỗi chung, không vẽ xem trước', () => {
    const c = base();
    c.navigation = { ...c.navigation, items: [{ page: 'cart', label: 'Giỏ' }, { page: 'news', label: 'Tin' }] };
    const r = check(c);
    expect(r.preview).toBeNull();
    expect(r.otherErrors[0]).toContain('Trang chủ');
  });

  it('so sánh bản nháp không phụ thuộc thứ tự khóa', () => {
    const c = base();
    const reordered = { ...c, theme: Object.fromEntries(Object.entries(c.theme).reverse()) } as AppConfig;
    expect(sameConfig(c, reordered)).toBe(true);
    expect(sameConfig(c, { ...c, theme: { ...c.theme, radius: 3 } })).toBe(false);
  });

  it('dữ liệu xem trước bỏ mục ẩn và xếp tin theo thứ tự rồi ngày mới nhất', () => {
    let n = 0;
    const item = (title: string, data: Record<string, unknown>, extra = {}) => ({ id: `0190a5f2-0000-7000-8000-${String(++n).padStart(12, '0')}`, createdAt: '2026-01-01T00:00:00.000Z', title, data, imageUrl: null, sortOrder: 0, visible: true, ...extra });
    const data = toBlockData({
      banner: [item('b1', {}, { visible: false })],
      service: [item('s1', { price: 1000 })],
      promotion: [],
      branch: [item('Quận 1', { address: '12 Lê Lợi' })],
      category: [item('an', {}, { id: '0190a5f2-0000-7000-8000-0000000000aa', visible: false })],
      product: [item('trong-an', { price: 1 }, { parentId: '0190a5f2-0000-7000-8000-0000000000aa' }), item('ngoai', { price: 2, description: 'd', gallery: [] })],
      post: [item('cu', { publishedAt: '2026-01-01', body: 'x' }), item('moi', { publishedAt: '2026-12-01' })],
    })!;
    expect(data.banners).toEqual([]);
    expect(data.branches![0]).toMatchObject({ name: 'Quận 1', address: '12 Lê Lợi' });
    expect(data.products!.map((p) => p.name)).toEqual(['ngoai']);
    expect(data.services![0]).toMatchObject({ name: 's1', price: 1000 });
    expect(data.news!.map((n) => [n.title, n.date])).toEqual([['moi', '01/12/2026'], ['cu', '01/01/2026']]);
  });
});

/** S29: kéo thả đổi thứ tự khối. */
describe('reorderById', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const ids = (l: { id: string }[]) => l.map((x) => x.id);

  it('kéo xuống và kéo lên đưa khối tới đúng chỗ thả', () => {
    expect(ids(reorderById(list, 'a', 'c'))).toEqual(['b', 'c', 'a']);
    expect(ids(reorderById(list, 'c', 'a'))).toEqual(['c', 'a', 'b']);
    expect(ids(reorderById(list, 'b', 'c'))).toEqual(['a', 'c', 'b']);
  });

  it('thả ra ngoài, thả tại chỗ hoặc id lạ: giữ nguyên danh sách (cùng tham chiếu, không gọi lưu)', () => {
    expect(reorderById(list, 'a', null)).toBe(list);
    expect(reorderById(list, 'a', 'a')).toBe(list);
    expect(reorderById(list, 'x', 'b')).toBe(list);
    expect(reorderById(list, 'a', 'x')).toBe(list);
  });

  it('đang khóa (đang lưu hay phát hành) thì không đổi thứ tự', () => {
    expect(reorderById(list, 'a', 'c', true)).toBe(list);
  });

  it('không sửa danh sách gốc', () => {
    reorderById(list, 'a', 'c');
    expect(ids(list)).toEqual(['a', 'b', 'c']);
  });
});

describe('thẻ Thanh menu (S181)', () => {
  it('tóm tắt đúng thứ tự mục đang có', () => {
    expect(navSummary({ showLabels: true, items: [{ page: 'home', label: 'Trang chủ' }, { page: 'account', label: 'Tôi' }] }, t)).toBe('2 mục: Trang chủ, Tôi');
  });

  it('mã của thẻ không trùng được với mã khối', () => {
    expect(NAV_BLOCK_ID).toBe('__nav');
  });
});

describe('mẫu thanh menu (S183)', () => {
  const P = '#ff0000';
  const shape = (key: string) => NAV_SHAPES.find((s) => s.key === key)!.style(P);
  const tone = (key: string) => NAV_TONES.find((s) => s.key === key)!.style(P);

  it('mọi kiểu và màu đều có tên, cấu hình hợp lệ và nhận ra lại được khi ghép với nhau', () => {
    for (const s of NAV_SHAPES) {
      for (const c of NAV_TONES) {
        const style = withNavTone(withNavShape(undefined, s.style(P)), c.style(P));
        expect([navShapeOf(style), navToneOf(style, P)]).toEqual([s.key, c.key]);
        const config = defaultAppConfig('A');
        if (style) config.navigation.style = style;
        expect(validateAppConfig(config).ok).toBe(true);
        expect(t(`nav.shape.${s.key}.name`) && t(`nav.tone.${c.key}`)).toBeTruthy();
      }
    }
  });

  it('đổi kiểu giữ màu và cỡ chữ; đổi màu giữ kiểu; về mặc định thì gỡ hẳn style', () => {
    const style = withNavShape({ ...tone('dark'), labelSize: 14, radius: 24, shape: 'raised' }, shape('notch'));
    expect(style).toEqual({ ...tone('dark'), labelSize: 14, shape: 'notch' });
    expect(withNavTone(style, tone('light'))).toEqual({ labelSize: 14, shape: 'notch' });
    expect(withNavShape({ shape: 'raised' }, shape('default'))).toBeUndefined();
  });

  it('cấu hình lưu từ trước S401 vẫn nhận đúng; chỉnh tay thì không trùng lựa chọn nào', () => {
    expect(navShapeOf({ radius: 24, margin: 10, shadow: 'md', border: false, activeRadius: 24 })).toBe('floating');
    expect(navShapeOf({ radius: 3 })).toBeNull();
    expect(navToneOf({ background: '#123456' }, P)).toBeNull();
  });

  it('thêm mục: lấy trang chưa có, đủ 5 mục thì thôi', () => {
    let nav: AppConfig['navigation'] | null = { showLabels: true, items: [{ page: 'home', label: 'Trang chủ' }, { page: 'cart', label: 'Giỏ' }], style: { shape: 'raised' } };
    nav = addNavItem(nav)!;
    expect(nav.items).toHaveLength(3);
    expect(nav.style).toEqual({ shape: 'raised' });
    nav = addNavItem(addNavItem(nav)!)!;
    expect(new Set(nav.items.map((i) => i.page)).size).toBe(5);
    expect(addNavItem(nav)).toBeNull();
  });

  it('bỏ lựa chọn cuối cùng thì gỡ hẳn style', () => {
    expect(patchNavStyle({ radius: 8 }, { radius: undefined })).toBeUndefined();
    expect(patchNavStyle(undefined, { iconSize: 24 })).toEqual({ iconSize: 24 });
  });
});

describe('trang trong khung xem trước (S185)', () => {
  it('mục trên thanh menu đứng trước, rồi tới các trang còn lại; bỏ trang phụ thuộc máy khách', () => {
    const nav = { showLabels: true, items: [{ page: 'home', label: 'Trang chủ' }, { page: 'orders', label: 'Đơn' }, { page: 'news', label: 'Tin' }] } as AppConfig['navigation'];
    const pages = previewPages(nav);
    expect(pages.slice(0, 2)).toEqual(['home', 'news']);
    expect(pages).toEqual(expect.arrayContaining(['products', 'services', 'account']));
    expect(pages).not.toContain('orders');
    expect(pages).not.toContain('cart');
    expect(new Set(pages).size).toBe(pages.length);
    expect(canPreview('cart')).toBe(false);
  });
});

describe('thêm khối theo kiểu đã chọn (S188)', () => {
  it('dùng đúng kiểu; kiểu lạ thì lấy kiểu đầu', () => {
    expect(newBlock('banner', [], 'A', '3:1').variant).toBe('3:1');
    expect(newBlock('banner', [], 'A', 'xyz').variant).toBe(BLOCK_DEFINITIONS.banner.variants[0]);
  });
});

/** Khách mua hàng đọc cấu hình này: đổi ngôn ngữ Portal không được làm nó đổi theo (ADR-006). */
describe('Portal ở ngôn ngữ khác', () => {
  const OTHERS = ['en', 'zh-CN'] as const;
  const VIETNAMESE = /[À-ỹđĐ]/;

  it.each(OTHERS)('%s: khối và mục mới vẫn ghi chữ tiếng Việt vào cấu hình', (locale) => {
    const other = translator(locale, 'builder');
    for (const type of BLOCK_TYPES) {
      const items = blockMeta(type, other).items;
      expect(items?.create()).toEqual(blockMeta(type, t).items?.create());
      if (items) expect(JSON.stringify(items.create())).toMatch(VIETNAMESE);
    }
    // Tên khối trên Portal thì đổi theo ngôn ngữ, chữ trong khối thì không.
    expect(blockMeta('category_grid', other).label).not.toBe('Danh mục');
    expect(newBlock('category_grid', [], 'x').props.title).toBe('Danh mục');
    expect(newBlock('cta', [], 'x').props).toMatchObject({ title: 'Đặt lịch hôm nay', buttonLabel: 'Đặt lịch' });
  });

  it.each(OTHERS)('%s: kiểm bản nháp không đổi cấu hình và cho cùng kết quả', (locale) => {
    const good = newBlock('news', [], 'x');
    const bad = newBlock('quick_actions', [good], 'x');
    (bad.props.items as { label: string }[])[0]!.label = '';
    const config = withBlocks(base(), [good, bad]);
    const before = JSON.stringify(config);
    const r = checkConfig(config, translator(locale, 'builder'));
    expect(JSON.stringify(config)).toBe(before);
    expect(r.preview).toEqual(check(config).preview);
    expect(r.preview).toEqual(previewConfig(config));
    expect(Object.keys(r.blockErrors)).toEqual(Object.keys(check(config).blockErrors));
  });

  it.each(OTHERS)('%s: câu lỗi không lẫn tiếng Việt, và không làm đổi câu lỗi tiếng Việt sau đó', (locale) => {
    const blocks = BLOCK_TYPES.map((type, i) => ({ ...newBlock(type, [], 'x'), id: `b${i}` }));
    const broken = blocks.flatMap((b, i) => [
      { ...b, id: `a${i}`, props: { ...b.props, title: '', columns: 9, limit: 999, link: { kind: 'x' }, source: { kind: 'category', limit: 999 } } },
      { ...b, id: `c${i}`, variant: 'xyz', props: { title: 'x'.repeat(999), items: [{ label: '', title: '', name: '', imageUrl: 'ftp://x', iconUrl: 'x' }] } },
      { ...b, id: `d${i}`, props: { title: 5, items: [], style: { titleColor: 'red' } } },
    ]);
    const c = withBlocks(base(), [...broken, { id: 'la', type: 'khong-co', variant: 'x', hidden: false, props: {} }] as RawBlock[]);
    const general = base();
    general.theme = { ...general.theme, primaryColor: 'đỏ', radius: 999 };
    general.navigation = { ...general.navigation, items: [{ page: 'cart', label: '' }, { page: 'cart', label: 'x' }] };
    const twice = base();
    twice.navigation = { ...twice.navigation, items: [{ page: 'cart', label: 'x' }, { page: 'cart', label: 'x' }] };
    const configs = [c, general, twice];
    const first = configs.map(check);
    const all = configs.flatMap((x) => {
      const r = checkConfig(x, translator(locale, 'builder'));
      return [...r.otherErrors, ...Object.values(r.blockErrors).flat()];
    });
    expect(all.length).toBeGreaterThan(20);
    expect(all.filter((m) => VIETNAMESE.test(m) || /Too |Invalid/.test(m))).toEqual([]);
    expect(configs.map(check)).toEqual(first);
  });
});

describe('câu lỗi ở màn Giao diện viết cho chủ tiệm (S394)', () => {
  const errorsOf = (config: AppConfig) => {
    const r = check(config);
    return [...r.otherErrors, ...Object.values(r.blockErrors).flat()];
  };

  it.each(BLOCK_TYPES)('khối %s: không lộ từ kỹ thuật hay tên thuộc tính', (type) => {
    const b = newBlock(type, [], 'x');
    const broken = [
      { ...b, id: 'a', props: { ...b.props, title: '', columns: 9, limit: 999, intervalMs: 1, link: { kind: 'x' }, action: 'x', source: { kind: 'category', limit: 5 } } },
      { ...b, id: 'b', variant: 'xyz', props: { title: 'x'.repeat(999), items: [{ label: '', title: '', name: '', imageUrl: 'ftp://x', iconUrl: 'x', link: {} }] } },
      { ...b, id: 'c', props: { ...b.props, items: [], source: {}, style: { titleColor: 'red', radius: 999, margin: 'x', backgroundImage: 'x', shadow: 'x' } } },
      { ...b, id: 'd', type: 'khong-co' },
    ] as RawBlock[];
    const all = errorsOf(withBlocks(base(), broken));
    expect(all.length).toBeGreaterThan(5);
    expect(all.filter((m) => /mong đợi|Đầu vào|Khóa |categoryId|https?|["<>=]|[a-z]\.[a-z]|^(source|items|variant|type|link|style)\b/i.test(m))).toEqual([]);
  });

  it('nói đúng ô và cách sửa', () => {
    const grid = newBlock('product_grid', [], 'x');
    const config = withBlocks(base(), [{ ...grid, props: { ...grid.props, source: { kind: 'category', limit: 5 } } }]);
    expect(errorsOf(config)).toEqual(['Danh mục: Hãy chọn danh mục']);
    const many = withBlocks(base(), Array.from({ length: 51 }, (_, i) => ({ ...grid, id: `b${i}` })));
    expect(errorsOf(many)).toEqual(['Các khối ở trang chủ: Nhiều nhất 50 mục']);
  });
});
