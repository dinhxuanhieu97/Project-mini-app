/** Danh mục khối cho hộp "Thêm khối": nhóm, mô tả, từ khóa tìm và các kiểu. Mã thuần, có test. */
import { BLOCK_DEFINITIONS, type BlockType } from '@saas/schema';
import { fold } from './fold';
import { BLOCK_META, addableTypes } from './builder';

export type PickerGroup = 'Mở đầu' | 'Bán hàng' | 'Nội dung' | 'Kết nối';
export const GROUP_ORDER: PickerGroup[] = ['Mở đầu', 'Bán hàng', 'Nội dung', 'Kết nối'];

interface Entry {
  group: PickerGroup;
  description: string;
  keywords: string;
}

export const PICKER: Record<BlockType, Entry> = {
  cta: { group: 'Kết nối', description: 'Tiêu đề, mô tả và một nút lớn để khách làm ngay.', keywords: 'kêu gọi nút đặt ngay liên hệ' },
  header: { group: 'Mở đầu', description: 'Tên cửa hàng, khẩu hiệu và ô tìm kiếm ở đầu trang.', keywords: 'tên logo tìm kiếm đầu trang' },
  banner: { group: 'Mở đầu', description: 'Ảnh lớn trượt ngang để giới thiệu ưu đãi, sự kiện.', keywords: 'ảnh slide quảng cáo' },
  quick_actions: { group: 'Mở đầu', description: 'Hàng nút tròn đi nhanh tới đặt lịch, sản phẩm, liên hệ.', keywords: 'nút lối tắt biểu tượng' },
  category_grid: { group: 'Bán hàng', description: 'Lưới danh mục để khách chọn nhóm hàng.', keywords: 'nhóm hàng danh mục' },
  product_grid: { group: 'Bán hàng', description: 'Lưới sản phẩm mới, nổi bật hoặc theo danh mục.', keywords: 'hàng bán giá mua' },
  service_grid: { group: 'Bán hàng', description: 'Danh sách dịch vụ có thời lượng, giá và nút đặt lịch.', keywords: 'đặt lịch liệu trình spa' },
  promotion: { group: 'Bán hàng', description: 'Thẻ ưu đãi, voucher, giảm giá (chỉ hiển thị).', keywords: 'khuyến mãi voucher giảm giá' },
  news: { group: 'Nội dung', description: 'Tin tức, bài viết mới của cửa hàng.', keywords: 'bài viết blog tin' },
  partners: { group: 'Nội dung', description: 'Logo thương hiệu, đối tác đồng hành cùng cửa hàng.', keywords: 'đối tác thương hiệu logo hãng' },
  benefits: { group: 'Nội dung', description: 'Các cam kết, lý do khách nên chọn cửa hàng.', keywords: 'cam kết lợi ích uy tín' },
  membership: { group: 'Kết nối', description: 'Thẻ thành viên để khách đăng nhập và theo dõi điểm.', keywords: 'hội viên tích điểm thẻ' },
  cta_oa: { group: 'Kết nối', description: 'Kêu gọi quan tâm hoặc chat với Zalo OA của cửa hàng.', keywords: 'zalo oa chat quan tâm' },
};

export interface PickerItem {
  type: BlockType;
  label: string;
  description: string;
  variants: readonly string[];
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
      .map((t) => ({ type: t, label: BLOCK_META[t].label, description: PICKER[t].description, variants: BLOCK_DEFINITIONS[t].variants }));
    if (items.length) sections.push({ group, items });
  }
  return sections;
}
