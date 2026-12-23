import { defaultAppConfig, validateAppConfig } from './index';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

describe('validateAppConfig', () => {
  it('chấp nhận cấu hình mặc định và điền giá trị mặc định cho props', () => {
    const r = validateAppConfig(defaultAppConfig('Luna Spa'), { runtimeVersion: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const header = r.config.pages.home.blocks[0]!;
    expect(header.props).toMatchObject({ title: 'Luna Spa', showSearch: true, verified: false });
    expect(r.config.features).toEqual({ miniChat: false, miniGame: false });
    expect(r.config.theme.radius).toBe(12);
  });

  it('từ chối loại khối không tồn tại', () => {
    const c = clone(defaultAppConfig('A')) as any;
    c.pages.home.blocks.push({ id: 'x', type: 'iframe', variant: 'v', props: {} });
    const r = validateAppConfig(c);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.issues[0]).toMatchObject({ path: ['pages', 'home', 'blocks', 3, 'type'] });
  });

  it('từ chối biến thể sai và props sai, báo đúng đường dẫn', () => {
    const c = clone(defaultAppConfig('A')) as any;
    c.pages.home.blocks[0].variant = 'h99';
    c.pages.home.blocks[0].props.title = '';
    const r = validateAppConfig(c);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const paths = r.issues.map((i) => i.path.join('.'));
    expect(paths).toContain('pages.home.blocks.0.variant');
    expect(paths).toContain('pages.home.blocks.0.props.title');
  });

  it('từ chối props lạ (strict) để không lén thêm tính năng', () => {
    const c = clone(defaultAppConfig('A')) as any;
    c.pages.home.blocks[0].props.script = 'alert(1)';
    expect(validateAppConfig(c).ok).toBe(false);
  });

  it('không cho liên kết ra website ngoài (điều khoản Zalo P1 Đ.8.2(j))', () => {
    const c = clone(defaultAppConfig('A')) as any;
    c.pages.home.blocks.push({
      id: 'qa',
      type: 'quick_actions',
      variant: 'icon-square',
      props: { items: [{ label: 'Web', link: { kind: 'url', href: 'https://evil.example' } }] },
    });
    expect(validateAppConfig(c).ok).toBe(false);

    c.pages.home.blocks[3].props.items[0].link = { kind: 'page', page: 'promotions' };
    expect(validateAppConfig(c).ok).toBe(true);
  });

  it('từ chối id khối trùng', () => {
    const c = clone(defaultAppConfig('A')) as any;
    c.pages.home.blocks[1].id = 'header';
    const r = validateAppConfig(c);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.issues.some((i) => i.message.includes('Trùng id'))).toBe(true);
  });

  it('nguồn "category" bắt buộc categoryId', () => {
    const c = clone(defaultAppConfig('A')) as any;
    c.pages.home.blocks[2].props.source = { kind: 'category' };
    expect(validateAppConfig(c).ok).toBe(false);
  });

  it('thanh điều hướng phải có Trang chủ và không trùng trang', () => {
    const c = clone(defaultAppConfig('A')) as any;
    c.navigation.items = [
      { page: 'products', label: 'SP' },
      { page: 'cart', label: 'Giỏ' },
    ];
    expect(validateAppConfig(c).ok).toBe(false);
    c.navigation.items = [
      { page: 'home', label: 'Nhà' },
      { page: 'home', label: 'Nhà 2' },
    ];
    expect(validateAppConfig(c).ok).toBe(false);
  });

  it('ảnh phải là https', () => {
    const c = clone(defaultAppConfig('A')) as any;
    c.theme.logoUrl = 'http://insecure.example/logo.png';
    expect(validateAppConfig(c).ok).toBe(false);
  });

  it('kiểm tra tương thích runtime: tính năng chưa có trong runtime v1 bị từ chối (ADR-001 D2)', () => {
    const c = clone(defaultAppConfig('A')) as any;
    c.features = { miniChat: false, miniGame: true };
    expect(validateAppConfig(c).ok).toBe(true); // không kiểm runtime thì chỉ kiểm cấu trúc
    const r = validateAppConfig(c, { runtimeVersion: 1 });
    expect(r.ok).toBe(false);
    expect(validateAppConfig(defaultAppConfig('A'), { runtimeVersion: 999 }).ok).toBe(false);
  });
});

describe('kiểu thanh menu và khung khối (S183)', () => {
  const withStyle = (nav: unknown, block: unknown) => {
    const c = clone(defaultAppConfig('A')) as any;
    c.navigation.style = nav;
    c.pages.home.blocks[0].props.style = block;
    return validateAppConfig(c, { runtimeVersion: 1 });
  };

  it('nhận kiểu hợp lệ và giữ nguyên giá trị', () => {
    const nav = { activeColor: '#ff0000', radius: 24, margin: 12, shadow: 'md', labelSize: 14, iconSize: 24, border: true };
    const block = { radius: 24, margin: 0, padding: 16, shadow: 'lg', background: '#ffffff', backgroundTo: '#000000', backgroundImage: 'https://a.vn/x.jpg' };
    const r = withStyle(nav, block);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.config.navigation.style).toEqual(nav);
    expect(r.config.pages.home.blocks[0]!.props.style).toEqual(block);
  });

  it.each([
    [{ radius: 99 }, {}],
    [{ css: 'x' }, {}],
    [{ shape: 'tron' }, {}],
    [{}, { margin: -1 }],
    [{}, { backgroundImage: 'javascript:alert(1)' }],
  ])('từ chối giá trị ngoài khuôn %j %j', (nav, block) => {
    expect(withStyle(nav, block).ok).toBe(false);
  });

  it('cấu hình cũ không bị thêm trường nào', () => {
    const r = validateAppConfig(defaultAppConfig('A'), { runtimeVersion: 1 });
    expect(r.ok && 'style' in r.config.navigation).toBe(false);
  });
});

describe('chat nổi và khối đối tác (S186)', () => {
  it('runtime v1 nhận miniChat và khối partners', () => {
    const c = clone(defaultAppConfig('A')) as any;
    c.features = { miniChat: true, miniGame: false };
    c.pages.home.blocks.push({ id: 'p1', type: 'partners', variant: 'grid', props: { title: 'Đối tác', items: [{ name: 'Hãng A' }, { name: 'Hãng B', imageUrl: 'https://a.vn/b.png' }] } });
    expect(validateAppConfig(c, { runtimeVersion: 1 }).ok).toBe(true);
  });

  it.each([[[]], [[{ name: '' }]], [[{ name: 'A', imageUrl: 'javascript:alert(1)' }]], [Array.from({ length: 13 }, () => ({ name: 'A' }))]])('từ chối danh sách đối tác sai khuôn', (items) => {
    const c = clone(defaultAppConfig('A')) as any;
    c.pages.home.blocks.push({ id: 'p1', type: 'partners', variant: 'grid', props: { title: 'Đối tác', items } });
    expect(validateAppConfig(c).ok).toBe(false);
  });
});

describe('khối kêu gọi hành động (S188)', () => {
  const withCta = (props: unknown) => {
    const c = clone(defaultAppConfig('A')) as any;
    c.pages.home.blocks.push({ id: 'c1', type: 'cta', variant: 'card', props });
    return validateAppConfig(c, { runtimeVersion: 1 });
  };
  it('runtime v1 nhận khối có tiêu đề, nút và nơi mở', () => {
    expect(withCta({ title: 'Đặt lịch ngay', buttonLabel: 'Đặt lịch', link: { kind: 'page', page: 'services' } }).ok).toBe(true);
  });
  it.each([
    [{ title: '', buttonLabel: 'Mở', link: { kind: 'chat_oa' } }],
    [{ title: 'A', buttonLabel: 'Mở', link: { kind: 'url', url: 'https://a.vn' } }],
    [{ title: 'A', buttonLabel: 'Mở' }],
  ])('từ chối %j', (props) => {
    expect(withCta(props).ok).toBe(false);
  });
});
