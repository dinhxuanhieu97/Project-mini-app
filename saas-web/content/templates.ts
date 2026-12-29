// Danh sách mẫu trong Kho mẫu, chép từ saas-api/src/templates/catalog.ts (đúng thứ tự).
// templates.spec.ts báo lỗi khi lệch. Ảnh: chụp khung điện thoại ở Portal /kho-mau/:slug, lưu public/shots/mau-<slug>.webp (400×811);
// nền thẻ: ảnh món đầu tiên của mẫu, public/shots/nen-<slug>.webp (rộng 360px). `color` là màu chính của mẫu.
import { shotUrl } from './shot-url';
import { banLeA } from './templates-ban-le-a';
import { banLeB } from './templates-ban-le-b';
import { banLeC } from './templates-ban-le-c';

export const templates = [
  { slug: 'spa', industry: 'spa', color: '#8a3b5c' },
  { slug: 'thoi-trang', industry: 'thoi-trang', color: '#2f4858' },
  { slug: 'fnb', industry: 'fnb', color: '#b4451f' },
  { slug: 'sieu-thi-mini', industry: 'sieu-thi', color: '#1f7a4d' },
  { slug: 'the-thao', industry: 'ban-le', color: '#2e6b1f' },
  { slug: 'linh-kien-dien-tu', industry: 'ban-le', color: '#174689' },
  { slug: 'vai-va-pho', industry: 'thoi-trang', color: '#963e32' },
  { slug: 'gao-dong-que', industry: 'sieu-thi', color: '#31573a', solidHeader: true },
  { slug: 'tiem-la-lanh', industry: 'ban-le', color: '#25675e' },
  { slug: 'tiem-som-mai', industry: 'ban-le', color: '#265b7b' },
  { slug: 'tiem-vay-may', industry: 'thoi-trang', color: '#743f68' },
  { slug: 'lanh-studio', industry: 'thoi-trang', color: '#6f4e37' },
  { slug: 'suong-beauty', industry: 'spa', color: '#9c3652' },
  ...banLeA,
  ...banLeB,
  ...banLeC,
  { slug: 'an-cu', industry: 'bat-dong-san', color: '#9a6f2b' },
  { slug: 'dat-lanh', industry: 'bat-dong-san', color: '#1f3a5f', solidHeader: true },
  { slug: 'song-xanh', industry: 'bat-dong-san', color: '#14506b' },
  { slug: 'phong-kham-tam-duc', industry: 'y-te', color: '#3b3a8f' },
  { slug: 'phong-kham-nang-am', industry: 'y-te', color: '#9c2f4f' },
  { slug: 'da-khoa-la-non', industry: 'y-te', color: '#0f766e', solidHeader: true },
  { slug: 'nha-xe-duong-may', industry: 'van-tai', color: '#b4530f' },
  { slug: 'truong-cau-vong', industry: 'giao-duc', color: '#1d4ed8', solidHeader: true },
  { slug: 'truong-ban-mai', industry: 'giao-duc', color: '#0e7490' },
  { slug: 'goc-tu-hoc', industry: 'giao-duc', color: '#0f7a4f' },
] as const;

export type TemplateCard = (typeof templates)[number];
export type Industry = TemplateCard['industry'];

/** Mẫu có đầu trang tô màu chính (headerVariant h2): thanh trạng thái của khung máy cùng màu. */
export const solidHeaders: ReadonlySet<string> = new Set(templates.filter((t) => 'solidHeader' in t && t.solidHeader).map((t) => t.slug));

export const templateShot = (slug: string) => shotUrl(`mau-${slug}.webp`);
export const templateBackdrop = (slug: string) => shotUrl(`nen-${slug}.webp`);

/** Ngành theo thứ tự xuất hiện đầu tiên, kèm số mẫu. */
export function templateIndustries(list: readonly TemplateCard[] = templates) {
  const counts = new Map<Industry, number>();
  for (const t of list) counts.set(t.industry, (counts.get(t.industry) ?? 0) + 1);
  return [...counts].map(([code, count]) => ({ code, count }));
}

/** Số mẫu hiện trước khi bấm "Xem thêm" (khi đang xem Tất cả). */
export const FIRST_TEMPLATES = 12;

/** Mẫu đang hiện theo ngành đã chọn; `hidden` là số mẫu còn chờ nút "Xem thêm". */
export function visibleTemplates(industry: Industry | null, all: boolean) {
  const list = industry ? templates.filter((t) => t.industry === industry) : templates;
  const shown = industry || all ? list : list.slice(0, FIRST_TEMPLATES);
  return { list, shown, hidden: list.length - shown.length };
}
