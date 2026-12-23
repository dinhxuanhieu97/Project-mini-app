import type { TemplateCard } from './templates';

/** Mẫu bán lẻ nhóm B, chép từ saas-api/src/templates/ban-le-b.ts (đúng thứ tự). */
export const banLeB: readonly TemplateCard[] = [
  { slug: 'nha-to-am', name: 'Nhà Tổ Ấm', industry: 'Bán lẻ', summary: 'Trưng bày nội thất và đồ trang trí theo từng phòng để khách dễ chọn cho nhà mình.', color: '#8a4f24' },
  { slug: 'tram-cong-nghe', name: 'Trạm Công Nghệ', industry: 'Bán lẻ', summary: 'Bán laptop, màn hình và phụ kiện máy tính, có giá giảm, mẹo dùng máy và nút chat Zalo.', color: '#1d4ed8' },
  { slug: 'bep-vui', name: 'Bếp Vui', industry: 'Bán lẻ', summary: 'Bán nồi chảo, dao thớt, bát đĩa và đồ điện bếp, đưa hàng giảm giá lên đầu trang.', color: '#c2410c' },
  { slug: 'dien-may-sang', name: 'Điện Máy Sáng', industry: 'Bán lẻ', summary: 'Bán tủ lạnh, máy giặt, tivi và đồ điện gia đình theo tám nhóm hàng.', color: '#0369a1', solidHeader: true },
];
