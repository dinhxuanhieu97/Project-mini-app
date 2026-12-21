import { siteUrl } from './site-url';

describe('siteUrl: đích logo Kho mẫu', () => {
  it('ưu tiên SITE_URL, bỏ dấu / cuối', () => {
    expect(siteUrl({ SITE_URL: 'https://www.example.vn/', WEB_DOMAIN: 'khac.vn', NODE_ENV: 'production' })).toBe('https://www.example.vn');
  });
  it('dựng từ WEB_DOMAIN khi không có SITE_URL', () => {
    expect(siteUrl({ WEB_DOMAIN: 'www.example.vn', NODE_ENV: 'production' })).toBe('https://www.example.vn');
  });
  it('bỏ qua tên miền .localhost mặc định của compose', () => {
    expect(siteUrl({ WEB_DOMAIN: 'web.localhost', NODE_ENV: 'production' })).toBeNull();
  });
  it('production chưa cấu hình thì null; dev về cổng 3300', () => {
    expect(siteUrl({ NODE_ENV: 'production' })).toBeNull();
    expect(siteUrl({ NODE_ENV: 'development' })).toBe('http://localhost:3300');
  });
});
