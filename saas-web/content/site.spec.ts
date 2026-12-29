import { portal, portalFor } from './site';

describe('liên kết sang Portal', () => {
  it('đăng ký mở màn đăng ký', () => {
    expect(portal.register).toMatch(/\/login\?che-do=dang-ky$/);
  });

  it('xem trước và dùng mẫu đúng đường dẫn', () => {
    expect(portal.template('spa')).toBe(`${portal.templates}/spa`);
    expect(portal.useTemplate('spa')).toBe(`${portal.templates}/spa/tao`);
  });

  it('bản tiếng Anh, Trung báo ngôn ngữ cho Portal; tiếng Việt thì không (S567)', () => {
    expect(new URL(portalFor('en').register).search).toBe('?che-do=dang-ky&ngon-ngu=en');
    for (const url of [portalFor('zh-CN').login, portalFor('zh-CN').templates, portalFor('zh-CN').template('spa'), portalFor('zh-CN').useTemplate('spa')]) {
      expect(new URL(url).search).toBe('?ngon-ngu=zh-CN');
    }
    expect(Object.values(portal).map((v) => (typeof v === 'string' ? v : v('spa'))).join()).not.toContain('ngon-ngu');
  });
});
