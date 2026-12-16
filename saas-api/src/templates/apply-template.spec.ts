import { defaultAppConfig, validateAppConfig, type AppConfig, type RawBlock } from '@saas/schema';
import { applyTemplate, type ContentCounts } from './apply-template';
import { TEMPLATES, findTemplate, templateConfig } from './catalog';

const valid = (c: unknown): AppConfig => {
  const r = validateAppConfig(structuredClone(c), { runtimeVersion: 1 });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.config;
};
const tpl = (slug: string) => valid(templateConfig(findTemplate(slug)!, findTemplate(slug)!.name));
const counts = (c: Partial<Record<keyof ContentCounts, number>>): ContentCounts =>
  Object.fromEntries((['product', 'service', 'category', 'banner', 'promotion', 'post'] as const).map((k) => [k, { total: c[k] ?? 0, visible: c[k] ?? 0 }])) as ContentCounts;
const GOODS = counts({ product: 6, category: 4, banner: 1, promotion: 1 });
const SERVICES = counts({ service: 4, banner: 1, promotion: 1 });
const types = (c: AppConfig) => c.pages.home.blocks.map((b) => b.type);
const find = (c: AppConfig, type: string) => c.pages.home.blocks.find((b) => b.type === type)!;
const withBlocks = (c: AppConfig, blocks: RawBlock[]): AppConfig => valid({ ...c, pages: { home: { ...c.pages.home, blocks } } });

describe('applyTemplate', () => {
  it('mọi cặp mẫu đều ra cấu hình hợp lệ, không mất khối nào của shop', () => {
    for (const from of TEMPLATES) {
      for (const to of TEMPLATES) {
        const before = tpl(from.slug);
        const after = applyTemplate(before, tpl(to.slug), from.sells === 'services' ? SERVICES : GOODS, 'Tiệm của tôi');
        expect(valid(after)).toEqual(after);
        const ids = after.pages.home.blocks.map((b) => b.id);
        expect(ids).toEqual(expect.arrayContaining(before.pages.home.blocks.map((b) => b.id)));
        expect(after.navigation.items).toEqual(before.navigation.items);
      }
    }
  });

  it('lấy màu, nền, thứ tự và kiểu của mẫu; giữ chữ và nút của shop', () => {
    const before = tpl('fnb');
    find(before, 'header').props.title = 'Quán Cô Ba';
    const target = tpl('gao-dong-que');
    const after = applyTemplate(before, target, GOODS, 'X');
    expect(after.theme.primaryColor).toBe(target.theme.primaryColor);
    expect(after.pages.home.background).toEqual(target.pages.home.background);
    expect(types(after)).toEqual(['header', 'category_grid', 'banner', 'quick_actions', 'product_grid', 'promotion']);
    expect(find(after, 'header')).toMatchObject({ variant: 'h2', props: { title: 'Quán Cô Ba' } });
    expect(find(after, 'quick_actions').props).toEqual(find(before, 'quick_actions').props);
  });

  it('giữ tỉ lệ banner, logo, khối đã ẩn, ảnh nền khối; bỏ màu riêng của khối và kiểu thanh menu', () => {
    const before = tpl('fnb');
    before.theme.logoUrl = 'https://cdn.test/logo.png';
    before.navigation.style = { background: '#000000' };
    Object.assign(find(before, 'banner'), { variant: '3:1', hidden: true });
    find(before, 'header').props.style = { background: '#ff0000', radius: 8 };
    find(before, 'product_grid').props.style = { titleColor: '#ffffff', backgroundImage: 'https://cdn.test/nen.png' };
    const after = applyTemplate(valid(before), tpl('spa'), GOODS, 'X');
    expect(after.theme.logoUrl).toBe('https://cdn.test/logo.png');
    expect(after.navigation.style).toBeUndefined();
    expect(find(after, 'banner')).toMatchObject({ variant: '3:1', hidden: true });
    expect(find(after, 'header').props.style).toEqual({ radius: 8 });
    expect(find(after, 'product_grid').props.style).toEqual({ titleColor: '#ffffff', backgroundImage: 'https://cdn.test/nen.png' });
  });

  it('tiệm bán hàng chọn mẫu spa: vẫn là sản phẩm, menu cũ, không thêm nút đặt lịch', () => {
    const before = valid(defaultAppConfig('Tiệm'));
    const after = applyTemplate(before, tpl('spa'), GOODS, 'Tiệm');
    expect(types(after)).toEqual(['header', 'banner', 'product_grid', 'promotion']);
    expect(after.navigation.items).toEqual(before.navigation.items);
  });

  it('tiệm dịch vụ chọn mẫu bán hàng: vẫn là dịch vụ', () => {
    const after = applyTemplate(tpl('spa'), tpl('linh-kien-dien-tu'), SERVICES, 'X');
    expect(types(after)).not.toContain('product_grid');
    expect(find(after, 'service_grid').variant).toBe('scroll');
  });

  it('shop đã xóa lưới hàng: thêm lại đúng loại của shop với chữ chung', () => {
    const base = tpl('thoi-trang');
    const before = withBlocks(base, base.pages.home.blocks.filter((b) => b.type === 'header'));
    const after = applyTemplate(before, tpl('spa'), GOODS, 'X');
    expect(() => valid(after)).not.toThrow();
    expect(find(after, 'product_grid').props.title).toBe('Sản phẩm');
  });

  it('không thêm khối hay nút dẫn tới chỗ trống', () => {
    const before = valid(defaultAppConfig('Tiệm'));
    const after = applyTemplate(before, tpl('fnb'), counts({ product: 3 }), 'Tiệm');
    expect(types(after)).not.toContain('category_grid');
    expect(types(after)).not.toContain('promotion');
    expect((find(after, 'quick_actions').props.items as { label: string }[]).map((i) => i.label)).not.toContain('Ưu đãi');
  });

  it.each([
    ['không có bài', { total: 0, visible: 0 }, false],
    ['chỉ có bài ẩn', { total: 2, visible: 0 }, false],
    ['có bài đang hiện', { total: 2, visible: 1 }, true],
  ] as const)('shop có hàng và %s: kiểm khối và lối tắt Tin tức', (_label, post, showNews) => {
    const before = valid(defaultAppConfig('Tiệm'));
    const shopCounts = { ...GOODS, post };
    const after = applyTemplate(before, tpl('song-xanh'), shopCounts, 'Tiệm');
    expect(types(after).includes('news')).toBe(showNews);
    const items = find(after, 'quick_actions').props.items as { link: { page?: string } }[];
    expect(items.some(({ link }) => link.page === 'news')).toBe(showNews);
  });

  it('shop trống nhận khối và lối tắt Tin tức của mẫu', () => {
    const after = applyTemplate(valid(defaultAppConfig('Tiệm')), tpl('song-xanh'), counts({}), 'Tiệm');
    expect(types(after)).toContain('news');
    expect(find(after, 'quick_actions').props.items).toEqual(find(tpl('song-xanh'), 'quick_actions').props.items);
  });

  it('nội dung đang ẩn: vẫn nhận ra loại hàng nhưng không thêm khối trống', () => {
    const base = tpl('spa');
    const before = withBlocks(base, [find(base, 'header')]);
    const hidden = counts({});
    hidden.service = { total: 2, visible: 0 };
    const after = applyTemplate(before, tpl('fnb'), hidden, 'X');
    expect(types(after)).toEqual(['header']);
    expect(after.navigation.items).toEqual(before.navigation.items);
  });

  it('shop chưa có hàng: theo trọn mẫu mới, kể cả menu', () => {
    const after = applyTemplate(valid(defaultAppConfig('Tiệm')), tpl('spa'), counts({}), 'Tiệm');
    expect(types(after)).toEqual(types(tpl('spa')));
    expect(after.navigation.items).toEqual(tpl('spa').navigation.items);
    expect(find(after, 'header').props.title).toBe('Tiệm');
  });

  it('khối trùng loại: khối đang hiện vào chỗ của mẫu, khối còn lại đứng sau khối cũ của nó', () => {
    const base = valid(defaultAppConfig('Tiệm'));
    const [header, banner, products] = base.pages.home.blocks as [RawBlock, RawBlock, RawBlock];
    const before = withBlocks(base, [{ ...products, id: 'an', hidden: true }, header, banner, products, { ...products, id: 'them' }]);
    const after = applyTemplate(before, tpl('thoi-trang'), counts({ product: 3, banner: 1 }), 'Tiệm');
    const ids = after.pages.home.blocks.map((b) => b.id);
    expect(ids.indexOf('them')).toBe(ids.indexOf('products') + 1);
    expect(ids[0]).toBe('an');
    expect(after.pages.home.blocks.find((b) => b.id === 'an')!.hidden).toBe(true);
  });

  it('shop đã có 50 khối: không thêm khối mới', () => {
    const base = valid(defaultAppConfig('Tiệm'));
    const before = withBlocks(base, Array.from({ length: 50 }, (_, i) => ({ ...base.pages.home.blocks[2]!, id: `p-${i}` })));
    expect(applyTemplate(before, tpl('fnb'), GOODS, 'Tiệm').pages.home.blocks).toHaveLength(50);
  });
});
