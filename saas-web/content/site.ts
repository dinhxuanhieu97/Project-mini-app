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

export const portal = {
  register: `${PORTAL}/login?che-do=dang-ky`,
  login: `${PORTAL}/login`,
  templates: `${PORTAL}/kho-mau`,
  template: (slug: string) => `${PORTAL}/kho-mau/${slug}`,
  /** Dùng mẫu: Portal mời đăng nhập nếu chưa đăng nhập rồi quay lại tạo cửa hàng từ mẫu. */
  useTemplate: (slug: string) => `${PORTAL}/kho-mau/${slug}/tao`,
};
