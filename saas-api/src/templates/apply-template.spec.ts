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

  it('đổi sang mẫu có nút chat giữa thanh menu thì bật chat; mẫu khác không tắt chat của shop (S459)', () => {
    const toTuDo = applyTemplate(tpl('fnb'), tpl('tu-do'), GOODS, 'X');
    expect(toTuDo.features.miniChat).toBe(true);
    expect(toTuDo.navigation.style).toEqual({ shape: 'raised' });
    expect(applyTemplate(toTuDo, tpl('spa'), GOODS, 'X').features.miniChat).toBe(true);
    const five = tpl('pho-dien');
    expect(applyTemplate(five, tpl('tu-do'), GOODS, 'X').features.miniChat).toBe(false);
  });

  it('giữ tỉ lệ banner, logo, khối đã ẩn, ảnh nền khối; bỏ màu riêng của khối; thanh menu theo kiểu của mẫu', () => {
    const before = tpl('fnb');
    before.theme.logoUrl = 'https://cdn.test/logo.png';
    before.navigation.style = { background: '#000000' };
    Object.assign(find(before, 'banner'), { variant: '3:1', hidden: true });
    find(before, 'header').props.style = { background: '#ff0000', radius: 8 };
    find(before, 'product_grid').props.style = { titleColor: '#ffffff', backgroundImage: 'https://cdn.test/nen.png' };
    const after = applyTemplate(valid(before), tpl('spa'), GOODS, 'X');
    expect(after.theme.logoUrl).toBe('https://cdn.test/logo.png');
    expect(after.navigation.style).toEqual({ shape: 'pill' });
    expect(applyTemplate(valid(before), tpl('vai-va-pho'), GOODS, 'X').navigation.style).toBeUndefined();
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

  describe('chữ theo ngành của mẫu (S284)', () => {
    const CTA = { title: 'Bạn cần hỏi thêm?', subtitle: 'Nhắn cửa hàng để được tư vấn.', buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' } };
    const benefits = { id: 'benefits', type: 'benefits', variant: 'row', hidden: false, props: { items: [{ title: 'Chọn dịch vụ' }, { title: 'Đến khám' }] } };
    /** Mẫu phòng khám có thêm khối ba bước, như Lá Non Care. */
    const clinic = () => {
      const t = tpl('phong-kham-nang-am');
      return withBlocks(t, [...t.pages.home.blocks, benefits]);
    };

    it.each([
      ['bán hàng sang dịch vụ', () => tpl('sieu-thi-mini'), clinic, GOODS],
      ['dịch vụ sang bán hàng', () => tpl('spa'), () => tpl('dat-lanh'), SERVICES],
      ['tạp hóa sang nhà đất, cùng loại hàng', () => tpl('sieu-thi-mini'), () => tpl('dat-lanh'), GOODS],
      ['hàng đang ẩn hết', () => tpl('sieu-thi-mini'), clinic, { ...counts({}), product: { total: 2, visible: 0 } }],
    ] as const)('%s: bỏ khối ba bước, lời mời dùng chữ chung và giữ kiểu của mẫu', (_label, shop, template, shopCounts) => {
      const target = template();
      expect(types(target)).toContain('benefits');
      const after = applyTemplate(shop(), target, shopCounts, 'X');
      expect(types(after)).not.toContain('benefits');
      const { style, ...text } = find(after, 'cta').props;
      expect(text).toEqual(CTA);
      expect(style).toEqual(find(target, 'cta').props.style);
      expect(find(after, 'cta').variant).toBe(find(target, 'cta').variant);
      expect(valid(after)).toEqual(after);
    });

    it('mọi mẫu: shop đã có hàng không nhận lời mời hay khối ba bước viết cho ngành khác', () => {
      for (const t of TEMPLATES) {
        for (const c of [GOODS, SERVICES]) {
          const after = applyTemplate(valid(defaultAppConfig('Tiệm')), tpl(t.slug), c, 'Tiệm');
          expect(types(after)).not.toContain('benefits');
          if (types(after).includes('cta')) expect(find(after, 'cta').props).toMatchObject(CTA);
        }
      }
    });

    const labels = (c: AppConfig) => (find(c, 'quick_actions').props.items as { label: string }[]).map((i) => i.label);

    it.each([
      ['tạp hóa sang nhà đất', 'dat-lanh', GOODS, ['Sản phẩm', 'Tư vấn', 'Đơn hàng']],
      ['tạp hóa có bài viết sang nhà đất', 'song-xanh', { ...GOODS, post: { total: 1, visible: 1 } }, ['Sản phẩm', 'Tin tức', 'Tư vấn']],
      ['tạp hóa sang quán ăn', 'fnb', GOODS, ['Sản phẩm', 'Ưu đãi', 'Đơn hàng', 'Tư vấn']],
      ['tiệm dịch vụ sang phòng khám', 'phong-kham-tam-duc', SERVICES, ['Dịch vụ', 'Lịch hẹn', 'Tư vấn']],
      ['tiệm dịch vụ chưa có ưu đãi', 'phong-kham-nang-am', counts({ service: 2 }), ['Dịch vụ', 'Tư vấn', 'Lịch hẹn']],
    ] as const)('lối tắt thêm mới dùng nhãn chung: %s (S285)', (_label, slug, shopCounts, expected) => {
      const after = applyTemplate(valid(defaultAppConfig('Tiệm')), tpl(slug), shopCounts, 'Tiệm');
      expect(labels(after)).toEqual(expected);
      expect(valid(after)).toEqual(after);
    });

    it('mọi mẫu: khối thêm mới không mang chữ nào của mẫu vào shop đã có hàng (S285)', () => {
      const all = { ...GOODS, service: { total: 1, visible: 1 }, post: { total: 1, visible: 1 } };
      const allowed = ['Tiệm', 'Sản phẩm', 'Dịch vụ', 'Danh mục', 'Ưu đãi', 'Tin tức', 'Giỏ hàng', 'Đơn hàng', 'Lịch hẹn', 'Tư vấn', 'Quan tâm', 'Official Account', ...Object.values(CTA).filter((v) => typeof v === 'string')];
      const base = valid(defaultAppConfig('Tiệm'));
      const header = withBlocks(base, [find(base, 'header')]);
      for (const t of TEMPLATES) {
        for (const c of [GOODS, SERVICES, all]) {
          for (const b of applyTemplate(header, tpl(t.slug), c, 'Tiệm').pages.home.blocks.slice(1)) {
            const items = (b.props.items ?? []) as Record<string, unknown>[];
            for (const text of [b.props, ...items].flatMap((p) => [p.title, p.subtitle, p.label, p.buttonLabel]).filter(Boolean)) expect(allowed).toContain(text);
          }
        }
      }
    });

    it.each([
      ['card', 'follow', { title: 'Tiệm', subtitle: 'Official Account', buttonLabel: 'Quan tâm', action: 'follow' }],
      ['card', 'chat', { title: 'Tiệm', subtitle: 'Official Account', buttonLabel: 'Chat Zalo', action: 'chat' }],
      ['chat', 'follow', { title: 'Tiệm', subtitle: 'Official Account', buttonLabel: 'Chat Zalo', action: 'chat' }],
    ])('thẻ Zalo OA %s/%s: mang tên shop, không mang lời mời hay thương hiệu của mẫu (S372)', (variant, action, expected) => {
      const base = tpl('sieu-thi-mini');
      const target = withBlocks(base, [
        ...base.pages.home.blocks,
        { id: 'oa', type: 'cta_oa', variant, hidden: false, props: { title: 'Mẫu Xinh', description: 'Quan tâm để nhận ưu đãi giày mới', buttonLabel: 'Nhận tin giày', action } },
        { id: 'partners', type: 'partners', variant: 'row', hidden: false, props: { title: 'Thương hiệu giày', items: [{ name: 'Mẫu A' }] } },
      ]);
      const after = applyTemplate(valid(defaultAppConfig('Tiệm')), target, GOODS, 'Tiệm');
      expect(find(after, 'cta_oa')).toMatchObject({ variant });
      expect(find(after, 'cta_oa').props).toEqual(expected);
      expect(types(after)).not.toContain('partners');
      expect(valid(after)).toEqual(after);
    });

    it('khối shop đã có: giữ nguyên chữ của shop', () => {
      const base = tpl('sieu-thi-mini');
      const own = [
        { ...benefits, props: { items: [{ title: 'Giao trong ngày' }] } },
        { id: 'cta', type: 'cta', variant: 'card', hidden: false, props: { title: 'Đặt sữa tươi', buttonLabel: 'Xem sữa', link: { kind: 'page', page: 'products' } } },
      ];
      const after = applyTemplate(withBlocks(base, [...base.pages.home.blocks, ...own]), clinic(), GOODS, 'X');
      expect(find(after, 'benefits').props).toEqual(own[0]!.props);
      expect(find(after, 'cta')).toMatchObject({ variant: 'banner', props: own[1]!.props });
    });

    it('shop chưa có hàng: nhận nguyên chữ của mẫu', () => {
      const after = applyTemplate(valid(defaultAppConfig('Tiệm')), clinic(), counts({}), 'Tiệm');
      for (const type of ['benefits', 'cta']) expect(find(after, type)).toEqual(find(clinic(), type));
    });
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

it('không đưa hàng nổi bật của mẫu sang cửa hàng đang có', () => {
  const template = valid(templateConfig({ ...findTemplate('lanh-studio')!, featured: { title: 'Đang giảm giá' }, homeOrder: ['header', 'featured', 'products'] }, 'Mẫu'));
  const none = { total: 0, visible: 0 };
  for (const product of [none, { total: 3, visible: 3 }]) {
    const after = applyTemplate(tpl('thoi-trang'), template, { product, service: none, category: none, banner: none, promotion: none, post: none }, 'Shop');
    const grids = after.pages.home.blocks.filter((b) => b.type === 'product_grid');
    expect(grids.map((b) => (b.props.source as { kind: string }).kind)).toEqual(['latest']);
  }
});

describe('lối tắt tới bài viết của mẫu (S440)', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const base = findTemplate('da-khoa-la-non')!;
  const title = base.news![0]!.title;
  const school = valid(templateConfig({
    ...base,
    actions: [['Thông báo', 'news', 'news'], ['Thời khóa biểu', 'calendar', { post: title }], ['Thực đơn tuần', 'heart', { post: title }], ['Xin nghỉ', 'message', 'chat_oa']],
    actionColumns: 4,
  }, 'Trường', new Map([[title, id]])));
  const actions = (c: AppConfig) => find(c, 'quick_actions').props as { columns: number; items: { label: string; link: unknown }[] };

  it('shop trống đổi sang mẫu: bài của mẫu không được chép nên bỏ lối tắt đó, bù Lịch hẹn', () => {
    expect(JSON.stringify(school)).toContain(id);
    const after = valid(applyTemplate(valid(defaultAppConfig('Trường')), school, counts({}), 'Trường'));
    expect(JSON.stringify(after)).not.toContain(id);
    expect(actions(after).items.map((i) => i.label)).toEqual(['Thông báo', 'Xin nghỉ', 'Lịch hẹn']);
    expect(actions(after).columns).toBe(3);
  });

  it('shop đã có dịch vụ và bài viết: chỉ nhận lối tắt tới trang', () => {
    const after = valid(applyTemplate(valid(defaultAppConfig('Trường')), school, counts({ service: 2, post: 1 }), 'Trường'));
    expect(actions(after).items.map((i) => i.label)).toEqual(['Tin tức', 'Tư vấn', 'Lịch hẹn']);
  });
});
