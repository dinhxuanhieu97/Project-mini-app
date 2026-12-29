import { publicLinks, registerUrl } from './public-links';
import { siteUrl } from './site-url';

const paths = (links: readonly { href: string }[]) => links.map((link) => link.href);
const product = ['/#tinh-nang', '/kho-mau'];
const legal = ['/dieu-khoan', '/chinh-sach-du-lieu'];

describe('điều hướng công khai', () => {
  it('chỉ đưa bảng giá và trợ giúp sang trang giới thiệu đã cấu hình', () => {
    const { header, footer } = publicLinks(siteUrl({ SITE_URL: 'https://example.org/' }));
    expect(paths(header)).toEqual([...product, 'https://example.org/bang-gia', 'https://example.org/huong-dan']);
    expect(paths(footer.product)).toEqual([...product, 'https://example.org/bang-gia']);
    expect(paths(footer.support)).toEqual(['https://example.org/huong-dan', 'https://example.org/faq']);
    expect(paths(footer.legal)).toEqual(legal);
    expect(registerUrl).toBe('/login?che-do=dang-ky');
  });

  it('chưa có địa chỉ thì giữ các liên kết trong Portal và bỏ cột hỗ trợ', () => {
    const { header, footer, pricing, faq } = publicLinks(siteUrl({ NODE_ENV: 'production' }));
    expect(paths(header)).toEqual(product);
    expect(paths(footer.product)).toEqual(product);
    expect(footer.support).toEqual([]);
    expect(paths(footer.legal)).toEqual(legal);
    expect(pricing).toBeNull();
    expect(faq).toBeNull();
  });
});
