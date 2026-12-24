import type { TemplateCard } from './templates';

/** Mẫu bán lẻ nhóm C, chép từ saas-api/src/templates/ban-le-c.ts (đúng thứ tự). */
export const banLeC: readonly TemplateCard[] = [
  { slug: 'gio-nha', name: 'Giỏ Nhà', industry: 'Siêu thị', summary: 'Bán trái cây, bánh, đồ uống và đồ bếp theo từng nhóm, có ưu đãi ngay trang chủ.', color: '#4a7311', solidHeader: true },
  { slug: 'cho-nha-minh', name: 'Chợ Nhà Mình', industry: 'Siêu thị', summary: 'Bán thịt, cá tôm, rau nêm và gia vị, có lối tắt đi chợ và mẹo chọn đồ tươi.', color: '#b42318', solidHeader: true },
  { slug: 'showroom-duong-moi', name: 'Showroom Đường Mới', industry: 'Bán lẻ', summary: 'Giới thiệu các dòng xe, nhận lịch xem xe và lái thử, báo giá qua Zalo.', color: '#1b4fb5' },
];
