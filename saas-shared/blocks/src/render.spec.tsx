import { SYSTEM_PAGES, BLOCK_DEFINITIONS, BLOCK_TYPES, RUNTIME_CAPABILITIES, defaultAppConfig, validateAppConfig, type AppConfig, type Link } from '@saas/schema';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProductCard, nextSlideLeft, type BlockContext } from './blocks';
import { CatalogPage, ProductDetail } from './catalog';
import { BlockBoundary } from './boundary';
import { contactView, pickProducts, searchContent, shownNav, withoutPrice, stockLeft, withStock, type BlockData, type ProductData } from './data';
import { AboutPage, AccountPage, BranchesPage, NewsPage, PAGE_COPY, PostDetail, PromotionsPage, ServiceDetail, ServiceList, accountMenu } from './pages';
import { BLOCK_RENDERERS, Block, BottomNav, ChatBubble, HomePage } from './render';
import { SearchPage } from './search';
import { VoucherTicket, voucherOffer, voucherTerms, voucherUntil } from './voucher';

const noop = { onNavigate: (_: Link) => undefined };

function validConfig(input: unknown): AppConfig {
  const r = validateAppConfig(input, { runtimeVersion: 1 });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.config;
}

/** Một khối hợp lệ cho mỗi loại, đủ để vẽ thử mọi biến thể. */
const SAMPLE_PROPS: Record<string, Record<string, unknown>> = {
  header: { title: 'Luna Spa', subtitle: 'Chăm sóc da', verified: true },
  banner: {},
  quick_actions: { items: [{ label: 'Đặt lịch', link: { kind: 'page', page: 'services' } }] },
  category_grid: { title: 'Danh mục' },
  product_grid: { title: 'Sản phẩm', source: { kind: 'latest' } },
  service_grid: { title: 'Dịch vụ', source: { kind: 'featured' } },
  promotion: { title: 'Ưu đãi' },
  cta_oa: { title: 'Quan tâm OA', buttonLabel: 'Quan tâm' },
  news: { title: 'Tin tức' },
  benefits: { items: [{ title: 'Chính hãng', icon: 'shield' }] },
  partners: { title: 'Đối tác', items: [{ name: 'Hãng A' }] },
  cta: { title: 'Đặt lịch ngay', buttonLabel: 'Đặt lịch', link: { kind: 'page', page: 'services' } },
  membership: {},
};

describe('@saas/blocks', () => {
  it('có renderer cho mọi loại khối mà runtime v1 hỗ trợ', () => {
    for (const t of RUNTIME_CAPABILITIES[1]!.blocks) expect(BLOCK_RENDERERS[t]).toBeDefined();
    expect(Object.keys(BLOCK_RENDERERS).sort()).toEqual([...BLOCK_TYPES].sort());
  });

  it('vẽ được mọi loại khối × mọi biến thể mà không lỗi', () => {
    const blocks = BLOCK_TYPES.flatMap((type) =>
      BLOCK_DEFINITIONS[type].variants.map((variant, i) => ({ id: `${type}-${i}`, type, variant, props: SAMPLE_PROPS[type] })),
    );
    const config = validConfig({ ...defaultAppConfig('Luna Spa'), pages: { home: { blocks } } });
    const html = renderToStaticMarkup(<HomePage config={config} ctx={{ ...noop, data: { membership: null } }} />);
    for (const b of blocks) expect(html).toContain(`data-block-id="${b.id}"`);
  });

  it('không vẽ khối bị ẩn và mục thao tác nhanh bị ẩn', () => {
    const config = validConfig({
      ...defaultAppConfig('Luna Spa'),
      pages: {
        home: {
          blocks: [
            { id: 'h', type: 'header', variant: 'h1', hidden: true, props: { title: 'ẨN-HEADER' } },
            {
              id: 'qa',
              type: 'quick_actions',
              variant: 'icon-square',
              props: {
                items: [
                  { label: 'Hiện', link: { kind: 'page', page: 'cart' } },
                  { label: 'ẨN-MỤC', hidden: true, link: { kind: 'page', page: 'cart' } },
                ],
              },
            },
          ],
        },
      },
    });
    const html = renderToStaticMarkup(<HomePage config={config} ctx={noop} />);
    expect(html).not.toContain('ẨN-HEADER');
    expect(html).not.toContain('ẨN-MỤC');
    expect(html).toContain('Hiện');
  });

  it('escape nội dung do chủ shop nhập (không chèn HTML)', () => {
    const config = validConfig({
      ...defaultAppConfig('x'),
      pages: { home: { blocks: [{ id: 'h', type: 'header', variant: 'h1', props: { title: '<img src=x onerror=alert(1)>' } }] } },
    });
    const html = renderToStaticMarkup(<HomePage config={config} ctx={noop} />);
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x');
  });

  it('thanh điều hướng đánh dấu trang hiện tại', () => {
    const config = validConfig(defaultAppConfig('x'));
    const html = renderToStaticMarkup(<BottomNav navigation={config.navigation} current="cart" onSelect={() => undefined} />);
    expect(html).toMatch(/aria-current="page" aria-label="Giỏ hàng"/);
    expect((html.match(/aria-current/g) ?? []).length).toBe(1);
  });

  describe('có dữ liệu CMS', () => {
    const SID = '0190a5f2-0000-7000-8000-000000000021';
    const data: BlockData = {
      services: [{ id: SID, name: 'Massage cổ vai gáy', price: 320000, originalPrice: 400000, sessions: 5, durationMin: 60, rating: 4.8, usedCount: 1650 }],
      promotions: [{ id: 'p1', title: 'Gói đôi', highlight: '25%', ctaLabel: 'Đặt ngay', link: { kind: 'page', page: 'services' } }],
      news: [{ id: 'n1', title: 'Tin <b>đậm</b>', tag: 'Cẩm nang', date: '28/11/2026' }],
      membership: { tierName: 'Hạng Bạc', points: 2450, nextTierName: 'Vàng', nextTierPoints: 5000 },
    };
    const config = () =>
      validConfig({
        ...defaultAppConfig('Luna Spa'),
        pages: {
          home: {
            blocks: [
              { id: 's', type: 'service_grid', variant: 'grid-2', props: SAMPLE_PROPS.service_grid },
              { id: 'p', type: 'promotion', variant: 'cards', props: SAMPLE_PROPS.promotion },
              { id: 'n', type: 'news', variant: 'list', props: SAMPLE_PROPS.news },
              { id: 'm', type: 'membership', variant: 'card', props: {} },
            ],
          },
        },
      });

    it('vẽ dữ liệu thay cho khung chờ: giá VND, % giảm, lượt dùng, điểm và tiến độ hạng', () => {
      const html = renderToStaticMarkup(<HomePage config={config()} ctx={{ ...noop, data }} />);
      expect(html).not.toContain('Chưa có nội dung');
      expect(html).toContain('320.000đ');
      expect(html).toContain('400.000đ');
      expect(html).toContain('-20%');
      expect(html).toContain('1.6k đã dùng');
      expect(html).toContain('Gói đôi');
      expect(html).toContain('2.450');
      expect(html).toContain('aria-valuenow="49"');
      expect(html).toContain('Tin &lt;b&gt;đậm&lt;/b&gt;');
    });

    it('không có dữ liệu: khung chờ và ẩn thẻ thành viên', () => {
      const html = renderToStaticMarkup(<HomePage config={config()} ctx={noop} />);
      expect(html).toContain('Chưa có nội dung');
      expect(html).not.toContain('data-block-id="m"');
      expect(html).not.toContain('320.000đ');
    });
  });
});

describe('sản phẩm và danh mục', () => {
  const data: BlockData = {
    categories: [
      { id: 'goc', name: 'Chăm sóc da' },
      { id: 'con', name: 'Serum', parentId: 'goc' },
      { id: 'khac', name: 'Tóc' },
    ],
    products: [
      { id: 'p1', name: 'Serum C', price: 90000, originalPrice: 120000, categoryId: 'con', createdAt: '2026-01-01T00:00:00.000Z' },
      { id: 'p2', name: 'Dầu gội', price: 50000, categoryId: 'khac', featured: true, createdAt: '2026-02-01T00:00:00.000Z' },
      { id: 'p3', name: 'Lẻ', price: 10000, createdAt: '2026-03-01T00:00:00.000Z' },
    ],
  };
  const names = (s: Parameters<typeof pickProducts>[1]) => pickProducts(data, s).map((p) => p.id);

  it('nguồn khối: mới nhất, nổi bật, theo danh mục gồm cả danh mục con', () => {
    expect(names({ kind: 'latest', limit: 2 })).toEqual(['p3', 'p2']);
    expect(names({ kind: 'featured', limit: 8 })).toEqual(['p2']);
    expect(names({ kind: 'category', categoryId: 'goc', limit: 8 })).toEqual(['p1']);
    expect(names({ kind: 'category', categoryId: 'khong-co', limit: 8 })).toEqual([]);
  });

  it('trang danh mục lọc theo lựa chọn, có cột danh mục con; id lạ thì hiện tất cả', () => {
    const page = (id: string | null) => renderToStaticMarkup(<CatalogPage data={data} categoryId={id} onCategory={() => undefined} onOpen={() => undefined} />);
    expect(page('con')).toContain('Serum C');
    expect(page('con')).not.toContain('Dầu gội');
    expect(page('goc')).toContain('blk-catalog__rail');
    expect(page('khac')).not.toContain('blk-catalog__rail');
    expect(page('xyz')).toContain('Lẻ');
  });

  it('trang chi tiết: % giảm, mô tả được escape, không có mô tả thì nhắc chat', () => {
    const base = { id: 'p1', name: 'Serum C', price: 90000, originalPrice: 120000, images: [] };
    const html = renderToStaticMarkup(<ProductDetail product={{ ...base, description: '<script>x</script>' }} related={[]} onOpen={() => undefined} />);
    expect(html).toContain('-25%');
    expect(html).toContain('&lt;script&gt;');
    expect(renderToStaticMarkup(<ProductDetail product={base} related={[]} onOpen={() => undefined} />)).toContain('Cửa hàng chưa viết mô tả');
  });
});

describe('thêm vào giỏ', () => {
  const data: BlockData = { products: [{ id: 'p1', name: 'Serum C', price: 90000 }] };

  it('nút "+" chỉ hiện khi nơi dùng cho phép đặt hàng, và không lồng trong nút khác', () => {
    const page = (onAdd?: (id: string) => void) =>
      renderToStaticMarkup(<CatalogPage data={data} categoryId={null} onCategory={() => undefined} onOpen={() => undefined} onAdd={onAdd} />);
    expect(page()).not.toContain('blk-product__add');
    const html = page(() => undefined);
    expect(html).toContain('aria-label="Thêm Serum C vào giỏ"');
    expect(html).toMatch(/<\/button><button type="button" class="blk-product__add"/);
  });

  it('thanh điều hướng hiện số món trong giỏ', () => {
    const config = validConfig(defaultAppConfig('x'));
    const html = renderToStaticMarkup(<BottomNav navigation={config.navigation} current="home" onSelect={() => undefined} badges={{ cart: 3 }} />);
    expect(html).toContain('aria-label="Giỏ hàng, 3 món"');
    expect(html).toContain('class="blk-count"');
  });
});

describe('kiểu thanh menu và khung khối (S183)', () => {
  it('thanh menu không có kiểu riêng thì không gắn style', () => {
    const config = validConfig(defaultAppConfig('x'));
    const html = renderToStaticMarkup(<BottomNav navigation={config.navigation} current="home" onSelect={() => undefined} />);
    expect(html).not.toContain('style=');
  });

  it('thanh menu dùng đúng màu, khung và cỡ đã chọn', () => {
    const config = validConfig(defaultAppConfig('x'));
    const navigation = { ...config.navigation, style: { activeColor: '#ff0000', radius: 24, margin: 12, iconSize: 24, shadow: 'md' as const } };
    const html = renderToStaticMarkup(<BottomNav navigation={navigation} current="home" onSelect={() => undefined} />);
    expect(html).toContain('--nav-active:#ff0000');
    expect(html).toContain('border-radius:24px');
    expect(html).toContain('margin:12px');
    expect(html).toContain('box-shadow:var(--blk-shadow-md)');
    expect(html).toContain('width="24"');
  });

  it.each(['raised', 'notch'] as const)('kiểu %s có nút giữa khi số mục lẻ, vẽ như thường khi số mục chẵn (S401)', (shape) => {
    const pages = ['home', 'products', 'cart', 'promotions', 'account'] as const;
    const draw = (n: number) =>
      renderToStaticMarkup(<BottomNav navigation={{ showLabels: true, items: pages.slice(0, n).map((p) => ({ page: p, label: p })), style: { shape } }} current="home" onSelect={() => undefined} badges={{ cart: 2 }} />);
    for (const n of [3, 5]) {
      const buttons = draw(n).split('<button').slice(1);
      expect(draw(n)).toContain(`blk-nav--${shape}`);
      expect(buttons.map((b) => b.includes('blk-nav__item--center'))).toEqual(pages.slice(0, n).map((_, i) => i === (n - 1) / 2));
    }
    for (const n of [2, 4]) expect(draw(n)).not.toMatch(/blk-nav--|--center/);
  });

  it.each(['raised', 'notch'] as const)('kiểu %s, số mục chẵn, có chat: nút chat đứng giữa; số mục lẻ thì giữ mục ở giữa (S459)', (shape) => {
    const pages = ['home', 'products', 'cart', 'promotions', 'account'] as const;
    const draw = (n: number) =>
      renderToStaticMarkup(<BottomNav navigation={{ showLabels: true, items: pages.slice(0, n).map((p) => ({ page: p, label: p })), style: { shape } }} current="home" onSelect={() => undefined} onChat={() => undefined} />);
    for (const n of [2, 4]) {
      const buttons = draw(n).split('<button').slice(1);
      expect(draw(n)).toContain(`blk-nav--${shape}`);
      expect(buttons.map((b) => b.includes('aria-label="Chat với cửa hàng"'))).toEqual(Array.from({ length: n + 1 }, (_, i) => i === n / 2));
    }
    expect(draw(5)).not.toContain('blk-nav__item--chat');
  });

  it('thanh lõm vẽ nền ở lớp riêng nên không gắn nền, viền, bóng lên khung (S401)', () => {
    const config = validConfig(defaultAppConfig('x'));
    const navigation = { showLabels: true, items: config.navigation.items.slice(0, 3), style: { shape: 'notch' as const, background: '#0f172a', radius: 16, margin: 8, shadow: 'md' as const, border: true } };
    const html = renderToStaticMarkup(<BottomNav navigation={navigation} current="home" onSelect={() => undefined} />);
    expect(html).toContain('style="--nav-radius:16px;--nav-margin:8px;--nav-bg:#0f172a"');
  });

  it('biểu tượng đậm: trang nào cũng có hình tô đặc, và chỉ mục đang mở được tô (S402)', () => {
    for (const page of SYSTEM_PAGES) {
      const other = page === 'home' ? ('cart' as const) : ('home' as const);
      const items = [page, other].map((p) => ({ page: p, label: p }));
      const [on, off] = renderToStaticMarkup(<BottomNav navigation={{ showLabels: true, items, style: { shape: 'solid' } }} current={page} onSelect={() => undefined} />).split('<button').slice(1);
      expect(on).toContain('fill="currentColor"');
      expect(off).not.toContain('fill="currentColor"');
    }
  });

  it('viên thuốc: vẽ với số mục bất kỳ, mục không hiện chữ vẫn có tên cho trình đọc màn hình (S402)', () => {
    for (const n of [2, 3, 4, 5]) {
      const items = SYSTEM_PAGES.slice(0, n).map((p) => ({ page: p, label: `Tên ${p}` }));
      const html = renderToStaticMarkup(<BottomNav navigation={{ showLabels: true, items, style: { shape: 'pill' } }} current="home" onSelect={() => undefined} />);
      expect(html).toContain('blk-nav--pill');
      for (const i of items) expect(html).toContain(`aria-label="${i.label}"`);
    }
  });

  it('khung khối áp bo góc, lề và ảnh nền', () => {
    const block = { id: 'c', type: 'news', variant: 'list', hidden: false, props: { title: 'Tin', hideTitle: false, hideSeeAll: false, limit: 5, style: { radius: 20, margin: 8, padding: 4, shadow: 'none', backgroundImage: 'https://a.vn/x y.jpg' } } };
    const data: BlockData = { products: [] };
    const html = renderToStaticMarkup(<Block block={block} ctx={{ data, onNavigate: () => undefined }} />);
    expect(html).toContain('border-radius:20px');
    expect(html).toContain('margin:8px 8px 0');
    expect(html).toContain('padding:4px');
    expect(html).toContain('box-shadow:none');
    expect(html).toContain('https://a.vn/x%20y.jpg');
  });
});

describe('phần dùng chung với khung xem trước (S185)', () => {
  it('danh sách dịch vụ: tên, thời lượng, giá, nút đặt lịch; trống thì báo', () => {
    const html = renderToStaticMarkup(<ServiceList services={[{ id: 's1', name: 'Gội đầu', price: 90000, durationMin: 45 }]} onOpen={() => undefined} onBook={() => undefined} />);
    expect(html).toContain('Gội đầu');
    expect(html).toContain('45 phút');
    expect(html).toContain('aria-label="Đặt lịch Gội đầu"');
    expect(renderToStaticMarkup(<ServiceList services={[]} onOpen={() => undefined} onBook={() => undefined} />)).toContain(PAGE_COPY.noServices);
  });

  it('menu trang Cá nhân chỉ hiện mục có nội dung', () => {
    const labels = (has: boolean) =>
      accountMenu({ news: has, promotions: has, branches: has ? 2 : 0, orders: 0, cart: 0, open: () => undefined })
        .flat()
        .map((i) => i.label);
    expect(labels(false)).toEqual(['Đơn hàng và lịch hẹn', 'Giỏ hàng', 'Giới thiệu cửa hàng', 'Chat với cửa hàng', 'Chính sách dữ liệu']);
    expect(labels(true)).toEqual(expect.arrayContaining(['Tin tức', 'Ưu đãi', 'Chi nhánh']));
  });
});

describe('chat nổi và khối đối tác (S186)', () => {
  it('khối đối tác: có logo thì hiện ảnh, không thì hiện tên', () => {
    const block = { id: 'p', type: 'partners', variant: 'row', hidden: false, props: { title: 'Đối tác', hideTitle: false, items: [{ name: 'Hãng A' }, { name: 'Hãng B', imageUrl: 'https://a.vn/b.png' }] } };
    const html = renderToStaticMarkup(<Block block={block} ctx={{ onNavigate: () => undefined }} />);
    expect(html).toContain('>Hãng A<');
    expect(html).toContain('alt="Hãng B"');
  });

  it('hàng tự trượt: tiến một ô, không quá mép, tới cuối thì về đầu, vừa một hàng thì đứng yên', () => {
    expect(nextSlideLeft(0, 300, 500, 96)).toBe(96);
    expect(nextSlideLeft(192, 300, 500, 96)).toBe(200);
    expect(nextSlideLeft(200, 300, 500, 96)).toBe(0);
    expect(nextSlideLeft(0, 300, 300, 96)).toBe(0);
  });

  it('khối kêu gọi: tiêu đề, mô tả và nút', () => {
    const block = { id: 'c', type: 'cta', variant: 'banner', hidden: false, props: { title: 'Ưu đãi tuần này', subtitle: 'Giảm cho khách mới', buttonLabel: 'Xem', link: { kind: 'chat_oa' } } };
    const html = renderToStaticMarkup(<Block block={block} ctx={{ onNavigate: () => undefined }} />);
    expect(html).toContain('Ưu đãi tuần này');
    expect(html).toContain('Giảm cho khách mới');
    expect(html).toMatch(/<button[^>]*>Xem<\/button>/);
  });

  it('nút chat có tên đọc được', () => {
    expect(renderToStaticMarkup(<ChatBubble onClick={() => undefined} />)).toContain('aria-label="Chat với cửa hàng"');
  });
});

describe('chặn lỗi từng khối', () => {
  // renderToStaticMarkup không chạy error boundary, nên thử trực tiếp vòng đời của lớp.
  const make = (watch: unknown[]) => new BlockBoundary({ blockId: 'x', watch, children: 'nội dung' });

  it('lỗi thì không vẽ khối đó; sửa khối hoặc nội dung đổi thì thử lại', () => {
    const b = make(['a']);
    expect(b.render()).toBe('nội dung');
    b.state = BlockBoundary.getDerivedStateFromError();
    expect(b.render()).toBeNull();

    const set = jest.spyOn(b, 'setState').mockImplementation(() => undefined);
    b.componentDidUpdate({ blockId: 'x', watch: ['a'], children: null });
    expect(set).not.toHaveBeenCalled();
    b.componentDidUpdate({ blockId: 'x', watch: ['cũ'], children: null });
    expect(set).toHaveBeenCalledWith({ failed: false });
  });
});

describe('trang tin tức, bài viết, ưu đãi, dịch vụ', () => {
  it('danh sách rỗng có câu giải thích', () => {
    expect(renderToStaticMarkup(<NewsPage news={[]} onOpen={() => undefined} />)).toContain(PAGE_COPY.noNews);
    expect(renderToStaticMarkup(<PromotionsPage promotions={[]} onNavigate={() => undefined} />)).toContain(PAGE_COPY.noPromotions);
  });

  it('bài viết thoát nội dung chủ shop nhập', () => {
    const html = renderToStaticMarkup(<PostDetail post={{ title: 'Tin', date: '01/11/2026', body: '<script>alert(1)</script>' }} />);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('chi tiết dịch vụ hiện giá, thời lượng, số buổi; thiếu thì mời chat', () => {
    const full = renderToStaticMarkup(<ServiceDetail service={{ id: '1', name: 'Massage', price: 300000, originalPrice: 400000, durationMin: 60, sessions: 5 }} />);
    for (const text of ['Massage', '300.000đ', '-25%', '60 phút', '5 buổi']) expect(full).toContain(text);
    expect(renderToStaticMarkup(<ServiceDetail service={{ id: '1', name: 'x', price: 1 }} />)).toContain(PAGE_COPY.noServiceInfo);
  });
});

describe('trang chi nhánh, giới thiệu, cá nhân', () => {
  it('chi nhánh có liên kết gọi điện chỉ gồm chữ số; thiếu thì không vẽ dòng', () => {
    const html = renderToStaticMarkup(<BranchesPage branches={[{ id: '1', name: 'Quận 1', address: '12 Lê Lợi', phone: '+84 901.234-567' }]} />);
    expect(html).toContain('href="tel:+84901234567"');
    expect(html).toContain('12 Lê Lợi');
    expect(html).not.toContain(PAGE_COPY.hours);
    expect(renderToStaticMarkup(<BranchesPage branches={[]} />)).toContain(PAGE_COPY.noBranches);
  });

  it('giới thiệu trống có câu giải thích; nội dung chủ shop nhập được thoát', () => {
    const empty = renderToStaticMarkup(<AboutPage name="Shop" profile={{}} />);
    expect(empty).toContain(PAGE_COPY.noIntro);
    expect(empty).not.toContain(PAGE_COPY.contact);
    expect(renderToStaticMarkup(<AboutPage name="Shop" profile={{ intro: '<img src=x>' }} />)).toContain('&lt;img');
  });

  it('cá nhân bỏ nhóm rỗng và hiện số lượng', () => {
    const html = renderToStaticMarkup(<AccountPage shopName="Shop" groups={[[{ icon: 'cart', label: 'Giỏ hàng', count: 3, onClick: () => undefined }], []]} />);
    expect(html.match(/<ul/g)).toHaveLength(1);
    expect(html).toContain('>3<');
  });
});

describe('logo cửa hàng', () => {
  it('trang giới thiệu hiện logo khi shop đã tải lên', () => {
    expect(renderToStaticMarkup(<AboutPage name="Shop" profile={{ logoUrl: 'https://cdn.example/l.png' }} />)).toContain('src="https://cdn.example/l.png"');
    expect(renderToStaticMarkup(<AboutPage name="Shop" profile={{}} />)).not.toContain('<img');
  });
});

/** S19: ô ảnh trống; S30: chấm ảnh và nhãn Hết hàng ở trang chi tiết. */
describe('ô ảnh và trang chi tiết sản phẩm', () => {
  const detail = (product: Parameters<typeof ProductDetail>[0]['product'], variantId?: string) =>
    renderToStaticMarkup(<ProductDetail product={product} related={[]} onOpen={() => undefined} variantId={variantId} />);
  const base = { id: 'p1', name: 'Serum C', price: 90000, images: [] as string[] };
  const count = (html: string, s: string) => html.split(s).length - 1;

  it('S19: không có ảnh thì ô ảnh mang lớp trống và icon, có ảnh thì không', () => {
    const empty = detail(base);
    expect(empty).toContain('blk-media blk-media--empty');
    expect(empty).toContain('blk-media__icon');
    const full = detail({ ...base, images: ['https://cdn.example/a.png'] });
    expect(full).not.toContain('blk-media--empty');
    expect(full).toContain('src="https://cdn.example/a.png"');
  });

  it('S30: 3 ảnh thì 3 chấm, chấm đầu đang chọn; 1 ảnh thì không có chấm', () => {
    const three = detail({ ...base, images: ['https://c/1.png', 'https://c/2.png', 'https://c/3.png'] });
    expect(three).toContain('blk-detail__dots');
    expect(count(three, 'class="blk-detail__dot ') + count(three, 'class="blk-detail__dot"')).toBe(3);
    expect(count(three, 'blk-detail__dot--active')).toBe(1);
    expect(three.indexOf('blk-detail__dot--active')).toBeLessThan(three.indexOf('class="blk-detail__dot"'));
    expect(detail({ ...base, images: ['https://c/1.png'] })).not.toContain('blk-detail__dots');
  });

  it('S30: sản phẩm tồn 0 thì hiện Hết hàng; còn hàng hoặc không có số tồn thì không', () => {
    expect(detail({ ...base, stock: 0 })).toContain('blk-detail__badge--sold-out');
    expect(detail({ ...base, stock: 3 })).not.toContain('sold-out');
    expect(detail(base)).not.toContain('sold-out');
  });

  it('S30: biến thể tồn 0 có nhãn riêng; chọn biến thể đó thì nhãn Hết hàng hiện ở giá', () => {
    const p = {
      ...base,
      variants: [
        { id: 'v1', name: '30ml', price: 90000, stock: 0 },
        { id: 'v2', name: '50ml', price: 120000, stock: 5 },
      ],
    };
    const none = detail(p);
    expect(count(none, 'blk-variant__sold-out')).toBe(1);
    expect(none).not.toContain('blk-detail__badge--sold-out');
    expect(detail(p, 'v1')).toContain('blk-detail__badge--sold-out');
    expect(detail(p, 'v2')).not.toContain('blk-detail__badge--sold-out');
  });
});

describe('S194: tồn kho', () => {
  const p: ProductData = { id: 'p1', name: 'Serum C', price: 90000 };
  const v = (id: string, stock?: number) => ({ id, name: id, price: 1000, ...(stock === undefined ? {} : { stock }) });
  const card = (x: ProductData) => renderToStaticMarkup(<ProductCard product={x} onOpen={() => undefined} onAdd={() => undefined} />);
  const page = (x: Partial<ProductData>, variantId?: string) => renderToStaticMarkup(<ProductDetail product={{ ...p, ...x, images: [] }} related={[]} onOpen={() => undefined} variantId={variantId} />);

  it('số còn: không theo dõi thì không giới hạn; có biến thể thì chỉ hết khi mọi biến thể hết', () => {
    expect(stockLeft(p)).toBeUndefined();
    expect(stockLeft({ ...p, stock: 0 })).toBe(0);
    expect(stockLeft({ variants: [v('a', 0), v('b', 3)] })).toBeUndefined();
    expect(stockLeft({ variants: [v('a', 0), v('b', 3)] }, 'b')).toBe(3);
    expect(stockLeft({ variants: [v('a', 0), v('b', 0)] })).toBe(0);
    expect(stockLeft({ variants: [v('a', 0), v('b')] })).toBeUndefined();
  });

  it('ghép số còn vào từng biến thể, thiếu số thì để trống', () => {
    expect(withStock<ProductData & { variantStock?: Record<string, number> }>({ ...p, variants: [v('a'), v('b')], variantStock: { a: 0 } })).toEqual({ ...p, variants: [v('a', 0), v('b')] });
    expect(withStock<ProductData>({ ...p, stock: 4 })).toEqual({ ...p, stock: 4, variants: [] });
  });

  it('thẻ hết hàng: có nhãn, bỏ nút thêm, vẫn mở xem được; còn ít thì ghi số', () => {
    const out = card({ ...p, stock: 0 });
    expect(out).toContain('Hết hàng');
    expect(out).not.toContain('blk-product__add');
    expect(out).toContain('class="blk-item"');
    expect(card({ ...p, stock: 5 })).toContain('Chỉ còn 5');
    expect(card({ ...p, stock: 6 })).not.toContain('Chỉ còn');
    expect(card(p)).not.toMatch(/Hết hàng|Chỉ còn/);
    expect(card(p)).toContain('blk-product__add');
  });

  it('chi tiết: biến thể hết bị khóa, biến thể còn ít ghi số', () => {
    const html = page({ variants: [v('M', 0), v('L', 2)] });
    expect(html.split('disabled=""').length - 1).toBe(1);
    expect(html).toContain('Chỉ còn 2');
    expect(html).not.toContain('blk-detail__badge--sold-out');
    expect(page({ variants: [v('M', 0), v('L', 0)] })).toContain('blk-detail__badge--sold-out');
  });
});

describe('S189', () => {
  function render(type: string, variant: string, data?: BlockData, preview?: 'builder' | 'picker') {
    const config = validConfig({
      ...defaultAppConfig('Tiệm'),
      pages: { home: { blocks: [{ id: 'new', type, variant, props: SAMPLE_PROPS[type] }] } },
    });
    return renderToStaticMarkup(<Block block={config.pages.home.blocks[0]!} ctx={{ ...noop, data, preview }} />);
  }

  describe.each(['card', 'compact'])('thẻ %s', (variant) => {
    it('không chiếm chỗ trong Mini App khi cửa hàng chưa tích điểm', () => {
      expect(render('membership', variant, {})).toBe('');
    });

    it('khung Builder hiển thị mẫu, có lời nhắc và giữ dấu chọn khối', () => {
      const html = render('membership', variant, {}, 'builder');
      expect(html).toContain('data-block-id="new"');
      expect(html).toContain('blk-member-sample--muted');
      expect(html).toContain('Khách chưa thấy thẻ này vì cửa hàng chưa có tích điểm');
      expect(html).toContain('Hạng Bạc');
      expect(html).toContain('2.450');
    });

    it('hộp thêm khối ghi Mẫu và hiện hạng, điểm', () => {
      const html = render('membership', variant, {}, 'picker');
      expect(html).toContain('>Mẫu<');
      expect(html).toContain('Hạng Bạc');
      expect(html).toContain('2.450');
    });

    it('mời đăng nhập khi đã có tích điểm nhưng khách chưa đăng nhập', () => {
      expect(render('membership', variant, { membership: null })).toContain('Đăng nhập để tích điểm');
    });

    it('hiện hạng và điểm thật khi có dữ liệu', () => {
      const html = render('membership', variant, { membership: { tierName: 'Hạng Vàng', points: 31 } });
      expect(html).toContain('Hạng Vàng');
      expect(html).toContain('31');
      expect(html).not.toContain('Đăng nhập để tích điểm');
    });
  });

  it.each([
    ['quick_actions', 'scroll', 'blk-actions--scroll'],
    ['quick_actions', 'feature', 'blk-actions--feature'],
    ['category_grid', 'image-cards', 'blk-cats--image-cards'],
    ['product_grid', 'grid-3', 'blk-cards--grid-3'],
    ['product_grid', 'feature', 'blk-cards--feature'],
    ['promotion', 'ticket', 'blk-promos__track--ticket'],
    ['news', 'feature', 'blk-news--feature'],
  ])('vẽ %s kiểu %s khi có và khi không có dữ liệu', (type, variant, css) => {
    const data: BlockData = {
      categories: [{ id: 'c', name: 'Chăm sóc da' }],
      products: [{ id: 'p', name: 'Kem dưỡng', price: 20000 }],
      promotions: [{ id: 'a', title: 'Gói đôi', highlight: '25%', ctaLabel: 'Xem', link: { kind: 'page', page: 'promotions' } }],
      news: [{ id: 'n', title: 'Mở cửa', date: '14/12/2026' }],
    };
    expect(render(type, variant, data)).toContain(css);
    const empty = render(type, variant, {});
    if (type === 'quick_actions') expect(empty).toContain('Đặt lịch');
    else expect(empty).toContain('Chưa có nội dung');
  });
});

describe('khối rỗng với khách (S374)', () => {
  const draw = (type: string, data?: BlockData, preview?: 'builder' | 'picker', props = SAMPLE_PROPS[type]) => {
    const config = validConfig({ ...defaultAppConfig('Tiệm'), pages: { home: { blocks: [{ id: 'k', type, variant: { banner: '16:9', category_grid: 'grid', promotion: 'cards', news: 'list' }[type] ?? 'grid-2', props }] } } });
    return renderToStaticMarkup(<Block block={config.pages.home.blocks[0]!} ctx={{ ...noop, data, preview }} />);
  };
  const none: BlockData = { banners: [], categories: [], promotions: [], news: [], products: [] };

  it.each(['banner', 'category_grid', 'promotion', 'news'])('%s: ẩn khi đã tải mà rỗng, vẫn hiện khung khi đang tải hoặc trong Builder', (type) => {
    expect(draw(type, none)).toBe('');
    expect(draw(type, undefined)).not.toBe('');
    expect(draw(type, none, 'builder')).toContain('Chưa có');
  });

  it('hàng nổi bật: ẩn khi không có món nào được đánh dấu', () => {
    const props = { title: 'Nổi bật', source: { kind: 'featured', limit: 4 } };
    expect(draw('product_grid', { ...none, products: [{ id: 'p', name: 'Áo', price: 1 }] }, undefined, props)).toBe('');
    expect(draw('product_grid', { ...none, products: [{ id: 'p', name: 'Áo', price: 1, featured: true }] }, undefined, props)).toContain('Áo');
    expect(draw('product_grid', none, undefined, props)).toBe('');
  });

  describe('Trang chủ của cửa hàng chưa có hàng (S391)', () => {
    const grid = (id: string, type = 'product_grid') => ({ id, type, variant: 'grid-2', props: { ...SAMPLE_PROPS[type], title: `Hàng ${id}`, source: { kind: 'latest', limit: 4 } } });
    const home = (data: BlockData | undefined, extra: Partial<BlockContext> = {}, blocks = [grid('mot'), grid('hai', 'service_grid')]) =>
      renderToStaticMarkup(<HomePage config={validConfig({ ...defaultAppConfig('Tiệm'), pages: { home: { blocks } } })} ctx={{ ...noop, data, ...extra }} />);

    it('nói một lần ở lưới đầu tiên, không kèm tiêu đề, khung chờ hay "Xem tất cả"', () => {
      const html = home({ ...none, services: [] });
      expect(html.match(/đang cập nhật/g)).toHaveLength(1);
      expect(html).not.toMatch(/Hàng (mot|hai)/); // tiêu đề như "Đang giảm giá" sẽ hứa thứ không có
      expect(html).not.toContain('blk-skeleton');
      expect(html).not.toContain('Xem tất cả');
    });

    it('nút nhắn chỉ có khi cửa hàng đã nối Zalo OA', () => {
      expect(home({ ...none, services: [] })).not.toContain('Nhắn cửa hàng');
      expect(home({ ...none, services: [] }, { onAsk: () => undefined })).toContain('Nhắn cửa hàng');
    });

    it('lưới kia có món thì ẩn lưới trống', () => {
      const html = home({ ...none, services: [{ id: 's', name: 'Gội đầu', price: 1 }] });
      expect(html).toContain('Gội đầu');
      expect(html).not.toContain('đang cập nhật');
    });

    it('shop có hàng mà lưới nổi bật chưa có món thì chỉ ẩn, không báo thiếu hàng', () => {
      const featured = { ...grid('noi-bat'), props: { title: 'Nổi bật', source: { kind: 'featured', limit: 4 } } };
      const html = home({ ...none, products: [{ id: 'p', name: 'Áo', price: 1 }] }, {}, [featured]);
      expect(html).not.toContain('đang cập nhật');
      expect(html).not.toContain('Nổi bật');
    });

    it('đang tải hoặc trong Builder thì vẫn là khung chờ', () => {
      expect(home(undefined)).toContain('blk-skeleton');
      expect(home({ ...none, services: [] }, { preview: 'builder' })).toContain('blk-skeleton');
    });
  });
});

describe('nội dung tải chậm hoặc lỗi (S445)', () => {
  const blocks = (['banner', 'category_grid', 'product_grid', 'service_grid', 'promotion', 'news', 'quick_actions'] as const).map((type) => ({
    id: type, type, variant: { banner: '16:9', category_grid: 'grid', promotion: 'cards', news: 'list', quick_actions: 'icon-circle' }[type as string] ?? 'grid-2', props: SAMPLE_PROPS[type],
  }));
  const home = (extra: Partial<BlockContext>) =>
    renderToStaticMarkup(<HomePage config={validConfig({ ...defaultAppConfig('Tiệm'), pages: { home: { blocks } } })} ctx={{ ...noop, ...extra }} />);

  it('đang tải: chỉ có khung chờ, không nói là chưa có gì', () => {
    const html = home({ contentState: 'loading' });
    expect(html).toContain('blk-skeleton');
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toMatch(/Chưa có|>Banner</);
  });

  it('tải lỗi: báo một lần kèm Thử lại, ẩn khối cần nội dung, giữ lối tắt', () => {
    const html = home({ contentState: 'failed', onRetry: () => undefined });
    expect(html.match(/Không tải được nội dung/g)).toHaveLength(1);
    expect(html).toContain('Thử lại');
    expect(html).not.toMatch(/blk-skeleton|Chưa có/);
    expect(html).toContain('data-block-id="quick_actions"');
    expect(html).not.toContain('data-block-id="news"');
  });

  it('đã có nội dung thì lần tải sau lỗi cũng không che mất', () => {
    const html = home({ contentState: 'failed', data: { products: [{ id: 'p', name: 'Áo', price: 1 }] } });
    expect(html).toContain('Áo');
    expect(html).not.toContain('Không tải được');
  });
});

describe('tìm hàng (S373)', () => {
  const data: BlockData = {
    categories: [{ id: 'c', name: 'Thời trang nữ' }],
    products: [{ id: '1', name: 'Áo thun cổ tròn', price: 1000, categoryId: 'c' }, { id: '2', name: 'Đèn ngủ', price: 2000 }],
    services: [{ id: 's', name: 'Giặt áo', price: 3000 }],
    news: [{ id: 'n', title: 'Mẹo giữ áo bền', date: '01/12/2026' }],
  };
  const ids = (q: string) => Object.values(searchContent(data, q)).flat().map((x) => x.id);

  it.each([
    ['ao', ['1', 's', 'n']],
    ['AO THUN', ['1']],
    ['tròn áo', ['1']],
    ['den ngu', ['2']],
    ['thoi trang', ['1']],
    ['   ', []],
    ['máy bay', []],
    ['.*', []],
  ])('gõ "%s"', (q, expected) => expect(ids(q)).toEqual(expected));

  it('đúng dấu đứng trước, không khớp giữa từ', () => {
    const d: BlockData = { services: ['Massage đá', 'Gội đầu', 'Chăm sóc da', 'Vali'].map((name) => ({ id: name, name, price: 1 })) };
    expect(searchContent(d, 'da').services.map((x) => x.id)).toEqual(['Chăm sóc da', 'Massage đá', 'Gội đầu']);
    expect(searchContent(d, 'ali').services).toEqual([]);
  });

  const page = (query: string, d = data) => {
    const f = () => undefined;
    return renderToStaticMarkup(<SearchPage data={d} query={query} placeholder="Tìm áo" onQuery={f} onOpen={f} onAdd={f} onService={f} onBook={f} onPost={f} onBrowse={f} />);
  };
  it('có kết quả, không có kết quả, chưa gõ, shop chưa có gì', () => {
    expect(page('ao')).toContain('3 kết quả cho “ao”');
    expect(page('xyz')).toContain('Không tìm thấy “xyz”');
    expect(page('xyz')).toContain('Xem tất cả sản phẩm');
    expect(page('')).toContain('Gõ tên món bạn cần tìm.');
    expect(page('', {})).not.toContain('Xem tất cả');
  });
});

describe('chấm trang của hàng ưu đãi', () => {
  const promo = (id: string) => ({ id, title: 'Gói đôi', highlight: '25%', ctaLabel: 'Xem', link: { kind: 'page' as const, page: 'promotions' as const } });
  const dots = (variant: string, n: number) => {
    const config = { schemaVersion: 1, theme: { primaryColor: '#000000', radius: 14 }, navigation: { items: [] }, pages: { home: { background: { kind: 'none' }, blocks: [{ id: 'p', type: 'promotion', variant, props: { title: 'Ưu đãi', hideTitle: false, hideSeeAll: false, limit: 8 } }] } } } as unknown as Parameters<typeof HomePage>[0]['config'];
    const html = renderToStaticMarkup(<HomePage config={config} ctx={{ onNavigate: () => undefined, data: { promotions: Array.from({ length: n }, (_, i) => promo(String(i))) } }} />);
    return (html.match(/class="blk-promos__dot[ "]/g) ?? []).length;
  };
  it('mỗi thẻ một chấm khi có từ hai ưu đãi; một thẻ hoặc kiểu vé thì không', () => {
    expect([dots('cards', 3), dots('vouchers', 2), dots('cards', 1), dots('ticket', 3)]).toEqual([3, 2, 0, 0]);
  });
});

describe('thẻ ưu đãi có ảnh', () => {
  const tag = (highlight: string) => {
    const html = renderToStaticMarkup(<PromotionsPage promotions={[{ id: 'a', title: 'Vợt giá tốt', label: 'Giảm đến', highlight, ctaLabel: 'Xem', link: { kind: 'page', page: 'products' } }]} onNavigate={() => undefined} />);
    return /<div class="(blk-promo__tag[^"]*)">(.*?)<\/div>/.exec(html)!;
  };
  it('nhãn và mức giảm nằm liền nhau trên ảnh', () => {
    expect(tag('30%')[2]!.replace(/<[^>]+>/g, '|')).toBe('|Giảm đến||30%|');
  });
  it('chỉ mức giảm ngắn dùng màu giảm giá; chữ mô tả dùng màu cửa hàng', () => {
    expect([tag('30%')[1], tag('Khám định kỳ')[1]]).toEqual(['blk-promo__tag', 'blk-promo__tag blk-promo__tag--text']);
  });
});

describe('vé mã giảm giá (S195)', () => {
  const lan = { code: 'LAN20', name: '', type: 'percent' as const, value: 20, maxDiscount: 50000, minSubtotal: 199000, endsAt: '2026-12-31T16:59:00.000Z' };
  it('hạn dùng: trong năm, sang năm, hết trong hôm nay, kết thúc đúng 0 giờ', () => {
    const now = Date.parse('2026-12-20T05:00:00Z');
    expect(voucherUntil(lan.endsAt, now)).toBe('HSD 31/12');
    expect(voucherUntil('2027-01-05T10:00:00Z', now)).toBe('HSD 05/01/2027');
    expect(voucherUntil('2026-12-20T12:30:00Z', now)).toBe('Hết hạn 19:30 hôm nay');
    expect(voucherUntil('2026-12-20T17:00:00Z', now)).toBe('Hết hạn 24:00 hôm nay');
    expect(voucherUntil('2026-12-31T17:00:00Z', now)).toBe('HSD 31/12');
  });

  it('điều kiện ghi rõ, không có điều kiện thì nói mọi đơn hàng', () => {
    expect([voucherOffer(lan), voucherTerms(lan)]).toEqual(['Giảm 20%', 'Tối đa 50.000đ · Đơn từ 199.000đ']);
    expect([voucherOffer({ type: 'freeship', value: 0 }), voucherTerms({ type: 'freeship', value: 0, minSubtotal: 0 })]).toEqual(['Miễn phí giao', 'Mọi đơn hàng']);
  });

  it('trang Ưu đãi: có mã hoặc có ưu đãi đều vẽ được; mã đã hết hạn thì bỏ, tên được escape', () => {
    const page = (vouchers: BlockData['vouchers']) => renderToStaticMarkup(<PromotionsPage promotions={[]} vouchers={vouchers} onNavigate={() => undefined} />);
    const open = { ...lan, name: '<b>Tri ân</b>', endsAt: '2099-01-01T00:00:00.000Z' };
    expect(page([open])).toContain('&lt;b&gt;Tri ân');
    expect(page([open])).toContain('Dùng ngay');
    expect(page([{ ...lan, endsAt: '2020-01-01T00:00:00.000Z' }])).toContain(PAGE_COPY.noPromotions);
  });
});

it('vé mã giảm giá vẽ theo mẫu shop chọn, không có thì mẫu đầu; số tiền dài dùng cỡ chữ nhỏ hơn', () => {
  const v = { code: 'LAN20', name: '', type: 'amount' as const, value: 1_000_000, minSubtotal: 0, endsAt: '2027-01-23T16:59:00.000Z' };
  const html = renderToStaticMarkup(<VoucherTicket voucher={v} />);
  expect(html).toContain('blk-voucher--stub');
  expect(html).toContain('blk-voucher__amount--long');
  expect(renderToStaticMarkup(<VoucherTicket voucher={{ ...v, style: 'framed' }} />)).toContain('blk-voucher--framed');
});

describe('shop chỉ nhận liên hệ (S508)', () => {
  const data: BlockData = {
    contactOnly: true,
    vouchers: [{ code: 'KM15', name: '', type: 'amount', value: 15000, minSubtotal: 0, endsAt: '2099-01-01T00:00:00.000Z', style: 'stub' }] as BlockData['vouchers'],
    products: [{ id: 'p', name: 'Căn hộ', price: 12500000, originalPrice: 15000000, variants: [{ id: 'v', name: 'Tầng cao', price: 13000000 }] }],
    services: [{ id: 's', name: 'Xem nhà', price: 200000, originalPrice: 300000 }],
  };
  const money = /\d[\d.]*đ|-\d+%/;

  it('không khối hay trang nào còn hiện giá, thay bằng Liên hệ', () => {
    const d = contactView(data);
    const config = validConfig({
      ...defaultAppConfig('A'),
      pages: { home: { blocks: (['product_grid', 'service_grid'] as const).flatMap((type) => BLOCK_DEFINITIONS[type].variants.map((variant, i) => ({ id: `${type}-${i}`, type, variant, props: SAMPLE_PROPS[type] }))) } },
    });
    const pages = [
      <HomePage config={config} ctx={{ ...noop, data: d }} />,
      <CatalogPage data={d} categoryId={null} onCategory={() => undefined} onOpen={() => undefined} />,
      <SearchPage data={d} query="căn" placeholder="" onQuery={() => undefined} onOpen={() => undefined} onService={() => undefined} onBook={() => undefined} onPost={() => undefined} onBrowse={() => undefined} />,
      <ProductDetail product={{ ...withoutPrice(data.products![0]!), images: [] }} related={d.products!} onOpen={() => undefined} />,
      <ServiceList services={d.services!} onOpen={() => undefined} onBook={() => undefined} />,
      <ServiceDetail service={d.services![0]!} />,
    ].map((p) => renderToStaticMarkup(p));
    for (const html of pages) {
      expect(html).toContain('Liên hệ');
      expect(html).not.toMatch(money);
      expect(html).not.toContain('vào giỏ');
    }
    expect(d.vouchers).toBeUndefined();
  });

  it('tắt công tắc thì giá giữ nguyên', () => {
    const open = { ...data, contactOnly: undefined };
    expect(contactView(open)).toBe(open);
  });

  it('bỏ Giỏ hàng khỏi thanh menu và trang Cá nhân', () => {
    const nav = { items: [{ page: 'home' }, { page: 'cart' }, { page: 'account' }] };
    expect(shownNav(nav, true).items.map((i) => i.page)).toEqual(['home', 'account']);
    expect(shownNav(nav, undefined)).toBe(nav);
    const labels = accountMenu({ news: false, promotions: false, branches: 0, orders: 0, cart: 0, contactOnly: true, open: () => undefined }).flat().map((i) => i.label);
    expect(labels).toContain('Lịch hẹn');
    expect(labels).not.toContain('Giỏ hàng');
  });
});
