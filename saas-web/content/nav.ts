import { homePath, type Locale } from './i18n/locales';
import { inGroup, type Landing } from './pages';
import { portal } from './site';

export type NavLink = { href: string; label: string; hint?: string; hrefLang?: string };
export type NavItem = NavLink | { label: string; links: NavLink[] };

const links = (group: Landing['group']) => inGroup(group).map((l) => ({ href: l.path, label: l.menu, hint: l.hint }));

export const nav: NavItem[] = [
  { label: 'Sản phẩm', links: [...links('san-pham'), { href: portal.templates, label: 'Kho mẫu', hint: 'Chọn mẫu rồi sửa theo ý bạn' }, { href: '/#tinh-nang', label: 'Tất cả tính năng', hint: 'Xem nhanh mọi phần có sẵn' }] },
  { label: 'Giải pháp', links: links('giai-phap') },
  { label: 'Ngành', links: links('nganh') },
  { href: '/bang-gia', label: 'Bảng giá' },
  {
    label: 'Hỗ trợ',
    links: [
      { href: '/huong-dan', label: 'Hướng dẫn', hint: 'Từng bước, có tên nút' },
      { href: '/faq', label: 'Câu hỏi thường gặp', hint: 'Chi phí, đơn, tiền, bảo mật' },
      { href: '/dieu-khoan', label: 'Điều khoản dịch vụ', hint: 'Dành cho chủ cửa hàng' },
      { href: '/chinh-sach-du-lieu', label: 'Chính sách dữ liệu', hint: 'Cách lưu và dùng thông tin' },
    ],
  },
];

/** Trang chủ dẫn thẳng tới bốn mục chính. Chân trang tiếng Việt và trang con giữ menu đầy đủ. */
export const homeNav: NavLink[] = [
  { href: '/#tinh-nang', label: 'Tính năng' },
  { href: portal.templates, label: 'Kho mẫu' },
  { href: '/bang-gia', label: 'Bảng giá' },
  { href: '/huong-dan', label: 'Hướng dẫn' },
];

export function homeLinks(links: NavLink[], locale: Locale): NavLink[] {
  return links.map((link) => {
    if (link.href.startsWith('/#')) return { ...link, href: homePath(locale) + link.href.slice(1) };
    if (locale !== 'vi' && link.href.startsWith('/')) return { ...link, hrefLang: 'vi' };
    return link;
  });
}
