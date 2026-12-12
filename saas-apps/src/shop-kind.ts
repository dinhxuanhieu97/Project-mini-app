/** Loại shop quyết định chữ và nút của trang đơn hàng / lịch hẹn. Mã thuần, có test. */
import type { BlockData } from '@saas/blocks';
import type { AppConfig } from '@saas/schema';
import { BOOKING_COPY, CART_COPY } from './shop-copy';

/**
 * Shop chỉ bán dịch vụ. Runtime không biết shop tạo từ mẫu nào: xét nội dung đang bán trước,
 * chưa có món nào (hoặc chưa tải xong) thì xét thanh điều hướng.
 */
export function sellsServicesOnly(nav: AppConfig['navigation']['items'], data: BlockData | undefined): boolean {
  if (data?.products?.length) return false;
  if (data?.services?.length) return true;
  const pages = nav.map((i) => i.page);
  return pages.includes('services') && !pages.includes('products') && !pages.includes('cart');
}

export function ordersCopy(servicesOnly: boolean) {
  return servicesOnly
    ? {
        title: 'Lịch hẹn',
        loading: 'Đang tải lịch hẹn…',
        error: BOOKING_COPY.loadError,
        empty: 'Bạn chưa có lịch hẹn nào trên thiết bị này.',
        browse: BOOKING_COPY.browse,
        browsePage: 'services' as const,
      }
    : {
        title: 'Đơn hàng',
        loading: CART_COPY.ordersLoading,
        error: CART_COPY.ordersError,
        empty: CART_COPY.noOrders,
        browse: CART_COPY.browse,
        browsePage: 'products' as const,
      };
}
export type OrdersCopy = ReturnType<typeof ordersCopy>;
