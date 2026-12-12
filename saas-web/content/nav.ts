import { inGroup, type Landing } from './pages';
import { portal } from './site';

export type NavLink = { href: string; label: string };
export type NavItem = NavLink | { label: string; links: NavLink[] };

const links = (group: Landing['group']) => inGroup(group).map((l) => ({ href: l.path, label: l.menu }));

export const nav: NavItem[] = [
  { label: 'Sản phẩm', links: [...links('san-pham'), { href: '/#tinh-nang', label: 'Tất cả tính năng' }] },
  { label: 'Giải pháp', links: links('giai-phap') },
  { label: 'Ngành', links: [...links('nganh'), { href: portal.templates, label: 'Kho mẫu' }] },
  { href: '/bang-gia', label: 'Bảng giá' },
  { href: '/huong-dan', label: 'Hướng dẫn' },
  { href: '/faq', label: 'Câu hỏi' },
];
