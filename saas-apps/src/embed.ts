import { APP_OPENED } from '@saas/schema';

/**
 * Portal không đọc được bên trong khung (khác tên miền), nên app tự báo khi đã vẽ xong.
 * Gửi tới '*' được vì tin không chứa dữ liệu; nơi nào được nhúng app do máy chủ quyết (frame-ancestors).
 */
export function announceOpened(win: Window = window) {
  if (win.parent !== win) win.parent.postMessage(APP_OPENED, '*');
}
