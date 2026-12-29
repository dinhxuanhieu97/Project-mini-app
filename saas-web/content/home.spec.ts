import { addonPlan, freeItems, phoneSlugs } from './home';
import { vi } from './i18n/vi';
import { addonCatalog, addons, vnd } from './pricing';
import { templates } from './templates';

describe('trang chủ', () => {
  it.each(['storage', 'branch'] as const)('lấy giá thấp nhất và đúng các gói %s dù đảo thứ tự', (prefix) => {
    const plan = addonPlan(prefix, vi.plans, 'vi', [...addonCatalog].reverse());
    const group = addons.filter((item) => item.key.startsWith(`${prefix}-`));
    expect(plan.price).toBe(vnd(Math.min(...group.map((item) => item.credit))));
    expect(plan.items).toEqual(group.map((item) => ({ name: item.name, price: vnd(item.credit) })));
  });

  it('ghép hạn mức với tên gọi dễ đọc', () => {
    expect(freeItems(vi.plans)).toEqual([
      '200 MB dung lượng ảnh',
      '500 sản phẩm',
      'Banner, dịch vụ, ưu đãi, tin tức, danh mục (200 mỗi loại)',
      '50 chi nhánh',
    ]);
  });

  it('ba màn hình dùng mẫu khác ngành, khác màu trong kho', () => {
    const phones = templates.filter((t) => phoneSlugs.includes(t.slug));
    expect(phones).toHaveLength(3);
    expect(new Set(phones.map((t) => t.industry)).size).toBe(3);
    expect(new Set(phones.map((t) => t.color)).size).toBe(3);
  });
});
