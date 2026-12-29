import type { Locale } from './i18n/locales';

/** Thông tin chủ dự án điền trước khi mở trang cho khách. Ô liên hệ để trống thì không hiển thị. */
export const site = {
  name: 'Mini App Portal',
  contact: { hotline: '', zalo: '', email: '' },
  /** `false`: chặn máy tìm kiếm. Đổi thành `true` khi chủ dự án cho mở. */
  indexable: false,
  /** Địa chỉ trang giới thiệu, dùng cho canonical và sitemap. */
  url: (process.env.NEXT_PUBLIC_SITE_URL || 'https://saas.dienmaykimbien.com.vn').replace(/\/$/, ''),
};

const PORTAL = process.env.NEXT_PUBLIC_PORTAL_URL || 'https://portal-dashboard.dienmaykimbien.com.vn';

/**
 * Liên kết sang Portal. Hai tên miền không chung cookie nên bản tiếng Anh, Trung gửi kèm `ngon-ngu` để Portal mở đúng tiếng (S567).
 * Tiếng Việt không gửi: trang con chỉ có tiếng Việt, gửi đi sẽ ghi đè ngôn ngữ người dùng đã chọn trong Portal.
 */
export function portalFor(locale: Locale) {
  const to = (path: string) => (locale === 'vi' ? PORTAL + path : `${PORTAL}${path}${path.includes('?') ? '&' : '?'}ngon-ngu=${locale}`);
  return {
    register: to('/login?che-do=dang-ky'),
    login: to('/login'),
    templates: to('/kho-mau'),
    template: (slug: string) => to(`/kho-mau/${slug}`),
    /** Dùng mẫu: Portal mời đăng nhập nếu chưa đăng nhập rồi quay lại tạo cửa hàng từ mẫu. */
    useTemplate: (slug: string) => to(`/kho-mau/${slug}/tao`),
  };
}

export const portal = portalFor('vi');
