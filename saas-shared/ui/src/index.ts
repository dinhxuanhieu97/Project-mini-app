// Giao diện web dùng chung Portal (saas-portal) và trang giới thiệu (saas-web). Không dùng cho Mini App (đó là @saas/blocks).
// CSS đi kèm: mỗi app nạp `@saas/ui/src/hover-action-card.css` và `phone-mockup.css` một lần (Portal ở app/layout.tsx, saas-web: thẻ ở app/page.tsx, khung máy ở app/layout.tsx).
export { HoverActionCard } from './HoverActionCard';
export type { HoverActionCardProps } from './HoverActionCard';
export { PhoneMockup, SCREEN_RATIO } from './PhoneMockup';
export type { PhoneMockupProps } from './PhoneMockup';
