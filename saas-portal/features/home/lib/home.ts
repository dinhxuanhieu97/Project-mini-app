export const industries = ['spa', 'thoi-trang', 'fnb', 'sieu-thi-mini'] as const;
export const slides = [...industries, 'the-thao', 'linh-kien-dien-tu', 'gao-dong-que', 'tiem-som-mai'] as const;
export type Slide = (typeof slides)[number];
export const templateUrl = (slug: Slide) => `/kho-mau/${slug}`;

export const highlights = [['payment', 'bank'], ['availability', 'calendar'], ['free', 'wallet']] as const;
export const features = [
  ['design', 'palette'], ['sales', 'receipt'], ['bookings', 'calendar'],
  ['alerts', 'bell'], ['content', 'box'], ['team', 'users'],
] as const;
export const steps = ['account', 'template', 'details', 'publish'] as const;
export const questions = ['coding', 'zalo', 'registration', 'price'] as const;

// Trang Tài nguyên cần phiên đăng nhập. Test đối chiếu các mức này với gói của API.
export const freePlan = { storageBytes: 200 * 1024 ** 2, products: 500, perKind: 200, branches: 50 } as const;

/** Giá mua thêm (Credit); test đối chiếu với migration của API. */
export const addonPlans = {
  storage: [['storage-5gb', 299], ['storage-20gb', 449], ['storage-100gb', 899]],
  branch: [['branch-1', 499], ['branch-5', 1499], ['branch-20', 4999]],
} as const;
export const addonMonths = 12;
