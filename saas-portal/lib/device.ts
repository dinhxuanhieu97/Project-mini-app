import type { AppConfig } from '@saas/schema';

/** Màn hình điện thoại chuẩn dùng cho mọi khung xem trước; bề ngang khớp baseline 375px của Mini App. */
export const DEVICE = { width: 375, height: 812 };
/** Viền máy vẽ quanh màn hình (S184). */
export const BEZEL = 10;
export const OUTER = { width: DEVICE.width + 2 * BEZEL, height: DEVICE.height + 2 * BEZEL };

/** Tỉ lệ để màn hình chuẩn nằm trọn trong chỗ đặt, giữ nguyên tỉ lệ hai cạnh và không phóng to quá cỡ thật. */
export function deviceScale(room: { width: number; height: number }): number {
  return Math.max(0, Math.min(1, room.width / OUTER.width, room.height / OUTER.height));
}

/** Đầu trang tô màu (kiểu h2, h4) thì thanh trạng thái của khung máy cùng màu, như máy thật. */
export function statusTone(config: Pick<AppConfig, 'pages' | 'theme'>) {
  const variant = config.pages.home.blocks.find((b) => b.type === 'header')?.variant;
  return variant === 'h2' || variant === 'h4' ? { background: config.theme.primaryColor, color: '#fff' } : undefined;
}
