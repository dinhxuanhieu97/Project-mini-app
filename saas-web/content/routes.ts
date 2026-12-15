import { guides, guidePath } from './guides';
import { landings } from './pages';

/** Mọi đường dẫn công khai của trang giới thiệu, dùng cho sitemap. */
export const routes: string[] = ['/', '/bang-gia', '/huong-dan', '/faq', '/dieu-khoan', '/chinh-sach-du-lieu', ...landings.map((l) => l.path), ...guides.map((g) => guidePath(g.slug))];
