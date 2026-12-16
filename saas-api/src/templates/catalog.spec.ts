import type { Link } from '@saas/schema';
import { TEMPLATES, templateConfig } from './catalog';

const page = (p: Extract<Link, { kind: 'page' }>['page']): Link => ({ kind: 'page', page: p });
const CHAT: Link = { kind: 'chat_oa' };

/** Nhãn nói gì thì nút mở đúng thứ đó (S159). Thêm hay đổi nút thì khai đích ở đây. */
const EXPECTED: Record<string, [label: string, link: Link][]> = {
  'the-thao': [],
  'linh-kien-dien-tu': [],
  'vai-va-pho': [],
  'gao-dong-que': [],
  'tiem-la-lanh': [['Xem sản phẩm', page('products')], ['Mở giỏ hàng', page('cart')], ['Xem đơn hàng', page('orders')], ['Xem thông tin', page('about')]],
  'tiem-som-mai': [],
  'an-cu': [],
  'song-xanh': [
    ['Giới thiệu', page('about')], ['Xem căn hộ', page('products')], ['Tin dự án', page('news')],
    ['Hẹn xem nhà', CHAT], ['Hỏi về giữ chỗ', CHAT],
  ],
  'dat-lanh': [
    ['Dự án', page('products')], ['Tư vấn Zalo', CHAT], ['Giới thiệu', page('about')],
  ],
  spa: [['Đặt lịch', page('services')], ['Ưu đãi', page('promotions')], ['Giới thiệu', page('about')], ['Tư vấn', CHAT]],
  'thoi-trang': [['Sản phẩm', page('products')], ['Ưu đãi', page('promotions')], ['Đơn hàng', page('orders')], ['Tư vấn', CHAT]],
  fnb: [['Thực đơn', page('products')], ['Ưu đãi', page('promotions')], ['Đơn hàng', page('orders')], ['Nhắn quán', CHAT]],
  'sieu-thi-mini': [['Sản phẩm', page('products')], ['Ưu đãi', page('promotions')], ['Đơn hàng', page('orders')], ['Hỗ trợ', CHAT]],
};

describe('templateConfig – nút thao tác nhanh', () => {
  it.each(TEMPLATES.map((t) => [t.slug, t] as const))('mẫu %s: mỗi nút mở đúng thứ nhãn nói', (slug, t) => {
    const block = templateConfig(t, 'Shop').pages.home.blocks.find((b) => b.type === 'quick_actions');
    const items = (block?.props as { items: { label: string; link: Link }[] } | undefined)?.items ?? [];
    if (EXPECTED[slug]?.length === 0) expect(block).toBeUndefined();
    expect(items.map((i) => [i.label, i.link])).toEqual(EXPECTED[slug]);
  });
});
