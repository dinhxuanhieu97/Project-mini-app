// Danh sách mẫu trong Kho mẫu, chép từ saas-api/src/templates/catalog.ts (đúng thứ tự).
// templates.spec.ts báo lỗi khi lệch. Ảnh: chụp khung điện thoại ở Portal /kho-mau/:slug, lưu public/shots/mau-<slug>.webp (400×811);
// nền thẻ: ảnh món đầu tiên của mẫu, public/shots/nen-<slug>.webp (rộng 360px). `color` là màu chính của mẫu.
import { shotUrl } from './shot-url';
import { banLeA } from './templates-ban-le-a';
import { banLeB } from './templates-ban-le-b';
import { banLeC } from './templates-ban-le-c';

export type TemplateCard = { slug: string; name: string; industry: string; summary: string; color: string; solidHeader?: true };

export const templates: readonly TemplateCard[] = [
  { slug: 'spa', name: 'Mộc Hương Spa', industry: 'Spa / Salon', summary: 'Giới thiệu dịch vụ, nhận đặt lịch theo giờ và gửi ưu đãi cho khách quen.', color: '#8a3b5c' },
  { slug: 'thoi-trang', name: 'Nắng Boutique', industry: 'Thời trang', summary: 'Trưng bày sản phẩm theo danh mục, nhận đơn giao tận nơi và chuyển khoản.', color: '#2f4858' },
  { slug: 'fnb', name: 'Bếp Góc Phố', industry: 'F&B', summary: 'Thực đơn có ảnh, giỏ hàng gọi món và thông báo đơn mới cho quán.', color: '#b4451f' },
  { slug: 'sieu-thi-mini', name: 'Chợ Xanh Mini', industry: 'Siêu thị', summary: 'Nhiều danh mục hàng thiết yếu, đặt giao trong ngày, trả khi nhận.', color: '#1f7a4d' },
  { slug: 'the-thao', name: 'Sport 247', industry: 'Bán lẻ', summary: 'Bán đồ thể thao theo từng môn, có ưu đãi và đặt giao tận nơi.', color: '#2e6b1f' },
  { slug: 'linh-kien-dien-tu', name: 'Bảng Mạch 68', industry: 'Bán lẻ', summary: 'Bán bo mạch, cảm biến, đèn LED và linh kiện điện tử theo từng nhóm.', color: '#174689' },
  { slug: 'vai-va-pho', name: 'Vải & Phố', industry: 'Thời trang', summary: 'Trưng bày áo khoác, áo len, sơ mi và túi theo từng nhóm để khách dễ chọn đồ.', color: '#963e32' },
  { slug: 'gao-dong-que', name: 'Gạo Đồng Quê', industry: 'Siêu thị', summary: 'Bán gạo và nếp theo từng loại, có giá theo túi để khách chọn cho bữa cơm nhà.', color: '#31573a', solidHeader: true },
  { slug: 'tiem-la-lanh', name: 'Tiệm Lá Lành', industry: 'Bán lẻ', summary: 'Trưng bày vật dụng vệ sinh và chăm sóc cá nhân để khách dễ tìm và đặt hàng.', color: '#25675e' },
  { slug: 'tiem-som-mai', name: 'Tiệm Sớm Mai', industry: 'Bán lẻ', summary: 'Trưng bày bàn chải, đồ rửa tay, khăn và bình nước theo từng nhóm.', color: '#265b7b' },
  { slug: 'tiem-vay-may', name: 'Tiệm Váy Mây', industry: 'Thời trang', summary: 'Trưng bày váy theo kiểu dáng và dịp mặc để khách dễ chọn.', color: '#743f68' },
  { slug: 'lanh-studio', name: 'Lanh Studio', industry: 'Thời trang', summary: 'Trưng bày trang phục, túi, giày và phụ kiện nữ theo từng nhóm để khách dễ phối đồ.', color: '#6f4e37' },
  { slug: 'suong-beauty', name: 'Sương Beauty', industry: 'Spa / Salon', summary: 'Trưng bày mỹ phẩm và đồ chăm sóc theo từng nhóm để khách dễ chọn và đặt hàng.', color: '#9c3652' },
  ...banLeA,
  ...banLeB,
  ...banLeC,
  { slug: 'an-cu', name: 'An Cư Land', industry: 'Bất động sản', summary: 'Giới thiệu tin thuê nhà theo loại hình và nhận liên hệ xem nhà qua Zalo.', color: '#9a6f2b' },
  { slug: 'dat-lanh', name: 'Hiên Nhà Mới', industry: 'Bất động sản', summary: 'Giới thiệu dự án, mức giữ chỗ minh họa và nhận tư vấn qua Zalo.', color: '#1f3a5f', solidHeader: true },
  { slug: 'song-xanh', name: 'Sông Xanh Residence', industry: 'Bất động sản', summary: 'Giới thiệu căn hộ ven sông, mức giữ chỗ minh họa và nhận tư vấn qua Zalo.', color: '#14506b' },
  { slug: 'phong-kham-tam-duc', name: 'Tâm Đức Clinic', industry: 'Y tế', summary: 'Giới thiệu dịch vụ khám gia đình, đặt lịch theo giờ và nhận câu hỏi qua Zalo.', color: '#3b3a8f' },
  { slug: 'phong-kham-nang-am', name: 'Nắng Ấm Clinic', industry: 'Y tế', summary: 'Giới thiệu dịch vụ khám và gói khám, nhận lịch hẹn và tư vấn qua Zalo.', color: '#9c2f4f' },
  { slug: 'da-khoa-la-non', name: 'Lá Non Care', industry: 'Y tế', summary: 'Giới thiệu dịch vụ khám, nhận lịch hẹn và hướng dẫn khách chuẩn bị trước khi đến.', color: '#0f766e', solidHeader: true },
  { slug: 'nha-xe-duong-may', name: 'Xe Đường Mây', industry: 'Vận tải', summary: 'Giới thiệu tuyến và giờ chạy, nhận đặt giữ chỗ và tư vấn qua Zalo.', color: '#b4530f' },
  { slug: 'truong-cau-vong', name: 'Trường Cầu Vồng', industry: 'Giáo dục', summary: 'Giới thiệu trường, nhận lịch tham quan theo cấp học, đăng thông báo và tra hồ sơ nhập học.', color: '#1d4ed8', solidHeader: true },
  { slug: 'truong-ban-mai', name: 'Trường Ban Mai', industry: 'Giáo dục', summary: 'Đăng thông báo, thời khóa biểu, thực đơn cho phụ huynh và nhận đăng ký hoạt động sau giờ học.', color: '#0e7490' },
  { slug: 'goc-tu-hoc', name: 'Góc Tự Học', industry: 'Giáo dục', summary: 'Giới thiệu khóa học và học phí của trung tâm, nhận đặt học thử và tư vấn qua Zalo.', color: '#0f7a4f' },
];

/** Mẫu có đầu trang tô màu chính (headerVariant h2): thanh trạng thái của khung máy cùng màu. */
export const solidHeaders: ReadonlySet<string> = new Set(templates.filter((t) => t.solidHeader).map((t) => t.slug));

export const templateShot = (slug: string) => shotUrl(`mau-${slug}.webp`);
export const templateBackdrop = (slug: string) => shotUrl(`nen-${slug}.webp`);

/** Ngành theo thứ tự xuất hiện đầu tiên, kèm số mẫu. */
export function templateIndustries(list: readonly TemplateCard[] = templates) {
  const counts = new Map<string, number>();
  for (const t of list) counts.set(t.industry, (counts.get(t.industry) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count }));
}

/** Số mẫu hiện trước khi bấm "Xem thêm" (khi đang xem Tất cả). */
export const FIRST_TEMPLATES = 8;

/** Mẫu đang hiện theo ngành đã chọn; `hidden` là số mẫu còn chờ nút "Xem thêm". */
export function visibleTemplates(industry: string | null, all: boolean) {
  const list = industry ? templates.filter((t) => t.industry === industry) : templates;
  const shown = industry || all ? list : list.slice(0, FIRST_TEMPLATES);
  return { list, shown, hidden: list.length - shown.length };
}
