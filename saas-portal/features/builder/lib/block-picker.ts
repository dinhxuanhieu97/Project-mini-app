/** Danh mục khối cho hộp "Thêm khối": nhóm, mô tả, từ khóa tìm và hình phác. Mã thuần, có test. */
import type { BlockType } from '@saas/schema';
import { fold } from './fold';
import { BLOCK_META, addableTypes } from './builder';

export type PickerGroup = 'Mở đầu' | 'Bán hàng' | 'Nội dung' | 'Kết nối';
export const GROUP_ORDER: PickerGroup[] = ['Mở đầu', 'Bán hàng', 'Nội dung', 'Kết nối'];

/** Hình phác: các hình chữ nhật [x, y, rộng, cao] trong khung 60x40. */
export type Sketch = [number, number, number, number][];

interface Entry {
  group: PickerGroup;
  description: string;
  keywords: string;
  sketch: Sketch;
}

const grid = (cols: number, rows: number): Sketch => {
  const out: Sketch = [];
  const w = (52 - (cols - 1) * 3) / cols;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([4 + c * (w + 3), 14 + r * 13, w, 10]);
  return out;
};

export const PICKER: Record<BlockType, Entry> = {
  header: { group: 'Mở đầu', description: 'Tên cửa hàng, khẩu hiệu và ô tìm kiếm ở đầu trang.', keywords: 'tên logo tìm kiếm đầu trang', sketch: [[4, 4, 24, 5], [4, 12, 16, 3], [4, 20, 52, 8]] },
  banner: { group: 'Mở đầu', description: 'Ảnh lớn trượt ngang để giới thiệu ưu đãi, sự kiện.', keywords: 'ảnh slide quảng cáo', sketch: [[4, 6, 52, 28]] },
  quick_actions: { group: 'Mở đầu', description: 'Hàng nút tròn đi nhanh tới đặt lịch, sản phẩm, liên hệ.', keywords: 'nút lối tắt biểu tượng', sketch: [[6, 14, 9, 9], [19, 14, 9, 9], [32, 14, 9, 9], [45, 14, 9, 9]] },
  category_grid: { group: 'Bán hàng', description: 'Lưới danh mục để khách chọn nhóm hàng.', keywords: 'nhóm hàng danh mục', sketch: grid(4, 2) },
  product_grid: { group: 'Bán hàng', description: 'Lưới sản phẩm mới, nổi bật hoặc theo danh mục.', keywords: 'hàng bán giá mua', sketch: grid(2, 2) },
  service_grid: { group: 'Bán hàng', description: 'Danh sách dịch vụ có thời lượng, giá và nút đặt lịch.', keywords: 'đặt lịch liệu trình spa', sketch: [[4, 6, 52, 8], [4, 17, 52, 8], [4, 28, 52, 8]] },
  promotion: { group: 'Bán hàng', description: 'Thẻ ưu đãi, voucher, giảm giá (chỉ hiển thị).', keywords: 'khuyến mãi voucher giảm giá', sketch: [[4, 8, 25, 24], [31, 8, 25, 24]] },
  news: { group: 'Nội dung', description: 'Tin tức, bài viết mới của cửa hàng.', keywords: 'bài viết blog tin', sketch: [[4, 6, 14, 12], [22, 8, 34, 3], [22, 14, 24, 3], [4, 24, 14, 12], [22, 26, 34, 3], [22, 32, 24, 3]] },
  benefits: { group: 'Nội dung', description: 'Các cam kết, lý do khách nên chọn cửa hàng.', keywords: 'cam kết lợi ích uy tín', sketch: [[6, 8, 10, 10], [20, 10, 34, 3], [6, 24, 10, 10], [20, 26, 34, 3]] },
  membership: { group: 'Kết nối', description: 'Thẻ thành viên để khách đăng nhập và theo dõi điểm.', keywords: 'hội viên tích điểm thẻ', sketch: [[6, 8, 48, 24], [10, 24, 20, 3]] },
  cta_oa: { group: 'Kết nối', description: 'Kêu gọi quan tâm hoặc chat với Zalo OA của cửa hàng.', keywords: 'zalo oa chat quan tâm', sketch: [[4, 8, 52, 24], [18, 22, 24, 6]] },
};

export interface PickerItem {
  type: BlockType;
  label: string;
  description: string;
  sketch: Sketch;
}
export interface PickerSection {
  group: PickerGroup;
  items: PickerItem[];
}

/** Nhóm các loại khối thêm được; `query` lọc theo tên, mô tả, từ khóa (không phân biệt hoa thường và dấu). */
export function pickerSections(query: string, types: BlockType[] = addableTypes()): PickerSection[] {
  const q = fold(query);
  const sections: PickerSection[] = [];
  for (const group of GROUP_ORDER) {
    const items = types
      .filter((t) => PICKER[t].group === group)
      .filter((t) => !q || fold(`${BLOCK_META[t].label} ${PICKER[t].description} ${PICKER[t].keywords}`).includes(q))
      .map((t) => ({ type: t, label: BLOCK_META[t].label, description: PICKER[t].description, sketch: PICKER[t].sketch }));
    if (items.length) sections.push({ group, items });
  }
  return sections;
}
