import { ImageUrl, MediaUrl, validateAppConfig, defaultAppConfig } from './index';

/** S27: URL ảnh cho khối chọn từ thư viện ảnh (http ở local, https ở production). */
describe('MediaUrl', () => {
  it.each(['https://cdn.example.com/a.png', 'http://localhost:4100/v1/public/media/m/1'])('nhận %s', (u) => {
    expect(MediaUrl.safeParse(u).success).toBe(true);
  });

  it.each([
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:image/png;base64,AAAA'],
    ['đường dẫn tương đối', '/v1/public/media/1'],
    ['có khoảng trắng', 'https://a.com/x y.png'],
    ['rỗng', ''],
    ['quá 2048 ký tự', `https://a.com/${'x'.repeat(2040)}`],
  ])('từ chối %s', (_n, u) => {
    expect(MediaUrl.safeParse(u).success).toBe(false);
  });

  it('ImageUrl (nhập tay) vẫn chỉ nhận https', () => {
    expect(ImageUrl.safeParse('http://localhost/a.png').success).toBe(false);
    expect(ImageUrl.safeParse('https://a.com/a.png').success).toBe(true);
  });

  it('logo khối Đầu trang nhận ảnh http từ thư viện, từ chối javascript:', () => {
    const c = defaultAppConfig('A') as any;
    const header = c.pages.home.blocks.find((b: { type: string }) => b.type === 'header');
    header.props.logoUrl = 'http://localhost:4100/v1/public/media/m/1';
    expect(validateAppConfig(c).ok).toBe(true);
    header.props.logoUrl = 'javascript:alert(1)';
    const r = validateAppConfig(c);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.issues[0]!.path).toContain('logoUrl');
  });
});
