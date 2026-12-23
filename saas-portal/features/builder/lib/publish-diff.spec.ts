import { AppConfig, defaultAppConfig } from '@saas/schema';
import { translator } from '../../../lib/i18n/messages';
import { describePublish } from './publish-diff';

const t = translator('vi', 'builder');
const base = (): AppConfig => AppConfig.parse(defaultAppConfig('Shop A'));

describe('so bản nháp với bản đang chạy khi xuất bản', () => {
  it('chưa xuất bản lần nào: báo lần đầu', () => {
    expect(describePublish(null, base(), t)).toEqual([expect.stringContaining('Lần xuất bản đầu tiên')]);
  });

  it('không đổi gì thì rỗng', () => {
    expect(describePublish(base(), base(), t)).toEqual([]);
  });

  it('màu, điều hướng và tính năng', () => {
    const live = base();
    const draft = base();
    draft.theme.primaryColor = '#112233';
    draft.navigation.items = draft.navigation.items.slice(0, 2);
    draft.features.miniChat = true;
    const lines = describePublish(live, draft, t);
    expect(lines).toContain(`Màu thương hiệu: ${live.theme.primaryColor} → #112233`);
    expect(lines.some((l) => l.startsWith('Thanh menu:'))).toBe(true);
    expect(lines).toContain('Chat với shop: bật');
  });

  it('chỉ đổi kiểu thanh menu thì nói đổi kiểu, không liệt kê lại các mục', () => {
    const draft = base();
    draft.navigation.style = { shape: 'raised' };
    expect(describePublish(base(), draft, t)).toEqual(['Thanh menu: đổi kiểu hoặc màu']);
  });

  it('khối: thêm, xóa, ẩn, sửa nội dung, đổi kiểu, đổi thứ tự', () => {
    const live = base();
    const blocks = live.pages.home.blocks;
    expect(blocks.length).toBeGreaterThanOrEqual(3);
    const draft = base();
    const d = draft.pages.home.blocks;
    d[0]!.hidden = true;
    d[1]!.props = { ...d[1]!.props, title: 'Tiêu đề mới tinh' };
    const removed = d.splice(2, 1)[0]!;
    d.reverse();
    d.push({ id: 'moi', type: 'news', variant: 'list', props: { title: 'Tin tức' } } as never);
    const lines = describePublish(live, draft, t);
    expect(lines.some((l) => l.startsWith('Xóa khối'))).toBe(true);
    expect(lines.some((l) => l.startsWith('Thêm khối'))).toBe(true);
    expect(lines.some((l) => l.startsWith('Ẩn khối'))).toBe(true);
    expect(lines.some((l) => l.startsWith('Sửa nội dung khối'))).toBe(true);
    expect(lines).toContain('Đổi thứ tự các khối trên trang chủ');
    expect(removed).toBeDefined();
  });

  it('chỉ đổi kiểu hiển thị', () => {
    const live = base();
    const draft = base();
    draft.pages.home.blocks[0]!.variant = live.pages.home.blocks[0]!.variant + '-x';
    expect(describePublish(live, draft, t)).toEqual([expect.stringContaining('Đổi kiểu hiển thị khối')]);
  });
});
