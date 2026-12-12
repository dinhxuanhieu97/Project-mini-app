import type { BlockData } from '@saas/blocks';
import type { SystemPage } from '@saas/schema';
import { ordersCopy, sellsServicesOnly } from './shop-kind';

const nav = (...pages: SystemPage[]) => pages.map((page) => ({ page, label: page }));
const SERVICE_NAV = nav('home', 'services', 'orders', 'account');
const GOODS_NAV = nav('home', 'products', 'cart', 'account');
const data = (services: number, products: number) =>
  ({ services: Array.from({ length: services }), products: Array.from({ length: products }) }) as unknown as BlockData;

describe('sellsServicesOnly', () => {
  it('nhận shop có dịch vụ mà không có sản phẩm là shop dịch vụ', () => {
    expect(sellsServicesOnly(GOODS_NAV, data(2, 0))).toBe(true);
  });

  it('nhận shop có sản phẩm là shop bán hàng, kể cả khi có thêm dịch vụ', () => {
    expect(sellsServicesOnly(SERVICE_NAV, data(0, 3))).toBe(false);
    expect(sellsServicesOnly(SERVICE_NAV, data(2, 3))).toBe(false);
  });

  it('chưa tải được nội dung thì xét thanh điều hướng', () => {
    expect(sellsServicesOnly(SERVICE_NAV, undefined)).toBe(true);
    expect(sellsServicesOnly(GOODS_NAV, undefined)).toBe(false);
  });

  it('chưa có món nào thì xét thanh điều hướng', () => {
    expect(sellsServicesOnly(SERVICE_NAV, data(0, 0))).toBe(true);
    expect(sellsServicesOnly(GOODS_NAV, data(0, 0))).toBe(false);
  });

  it('thanh điều hướng có cả Dịch vụ lẫn Giỏ hàng thì giữ cách hiện của shop bán hàng', () => {
    expect(sellsServicesOnly(nav('home', 'services', 'cart'), undefined)).toBe(false);
    expect(sellsServicesOnly(nav('home', 'services', 'products'), undefined)).toBe(false);
  });
});

describe('ordersCopy', () => {
  it('shop dịch vụ nói về lịch hẹn và mở trang Dịch vụ', () => {
    expect(ordersCopy(true)).toMatchObject({
      title: 'Lịch hẹn',
      empty: 'Bạn chưa có lịch hẹn nào trên thiết bị này.',
      browse: 'Xem dịch vụ',
      browsePage: 'services',
    });
  });

  it('shop bán hàng giữ chữ đơn hàng và mở trang Sản phẩm', () => {
    expect(ordersCopy(false)).toMatchObject({
      title: 'Đơn hàng',
      empty: 'Bạn chưa có đơn nào trên thiết bị này.',
      browse: 'Xem sản phẩm',
      browsePage: 'products',
    });
  });
});
