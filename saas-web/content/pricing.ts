/** Chép từ BR-060, BR-061, BR-063; `pricing.spec.ts` chặn lệch so với migration của API. */
export const VND_PER_CREDIT = 1000;

export const freeLimits = [
  { label: 'Dung lượng ảnh', value: '200 MB' },
  { label: 'Sản phẩm', value: '500' },
  { label: 'Banner, dịch vụ, ưu đãi, tin tức, danh mục', value: '200 mỗi loại' },
  { label: 'Chi nhánh', value: '50' },
];

export const addons = [
  { key: 'storage-5gb', name: '+5 GB dung lượng', credit: 149 },
  { key: 'storage-30gb', name: '+30 GB dung lượng', credit: 449 },
  { key: 'storage-100gb', name: '+100 GB dung lượng', credit: 899 },
  { key: 'branch-1', name: '+1 chi nhánh', credit: 499 },
  { key: 'branch-5', name: '+5 chi nhánh', credit: 1499 },
  { key: 'branch-20', name: '+20 chi nhánh', credit: 4999 },
];

export const vnd = (credit: number) => `${(credit * VND_PER_CREDIT).toLocaleString('vi-VN')}đ`;
