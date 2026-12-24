import type { NavStyle } from '@saas/schema';

/**
 * Kiểu thanh menu của từng mẫu (S458), để Kho mẫu không giống nhau. Mẫu không ghi ở đây dùng thanh mặc định.
 * Hai kiểu nút giữa (`raised`, `notch`) chỉ vẽ khi thanh có số mục lẻ, hoặc số mục chẵn và mẫu bật `miniChat` (S459).
 */
export const NAV_SHAPES: Readonly<Record<string, NonNullable<NavStyle['shape']>>> = {
  'tu-do': 'raised', 'pho-dien': 'raised', 'be-bong': 'raised', 'cho-nha-minh': 'raised',
  'tram-cong-nghe': 'notch', 'dien-may-sang': 'notch', 'gio-nha': 'notch',
  'thoi-trang': 'pill', 'lanh-studio': 'pill', 'tiem-vay-may': 'pill', 'suong-beauty': 'pill', spa: 'pill',
  fnb: 'solid', 'bep-vui': 'solid', 'the-thao': 'solid', 'nha-boss': 'solid', 'sieu-thi-mini': 'solid', 'gao-dong-que': 'solid',
  'phong-kham-tam-duc': 'underline', 'phong-kham-nang-am': 'underline', 'da-khoa-la-non': 'underline',
  'an-cu': 'underline', 'dat-lanh': 'underline', 'song-xanh': 'underline',
  'nha-xe-duong-may': 'underline', 'truong-cau-vong': 'underline',
};
