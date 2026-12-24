/** Kho mẫu: cấu hình Mini App kèm nội dung mẫu để tạo nhanh một cửa hàng mới. */
import { z } from 'zod';
import type { AppConfig } from './app-config';
import type { PublicContent } from './content';
import { ShortText } from './primitives';

export const TemplateSlug = z.string().regex(/^[a-z0-9-]{1,40}$/, 'Mã mẫu không hợp lệ');

export interface TemplateView {
  slug: string;
  name: string;
  industry: string;
  summary: string;
  config: AppConfig;
  /** Cùng hình dạng với Public API nội dung, để vẽ xem trước bằng đúng khối của Mini App. */
  content: PublicContent;
  /**
   * Mô tả sản phẩm và nội dung bài viết theo id, để Mini App mở trang chi tiết khi xem mẫu (`?mau=`, S336).
   * Chỉ có khi đọc một mẫu; danh sách mẫu không gửi để nhẹ.
   */
  details?: TemplateDetails;
}

const DetailText = z.record(z.uuid(), z.string().max(20000));
export const TemplateDetails = z.object({ products: DetailText.default({}), posts: DetailText.default({}) });
export type TemplateDetails = z.infer<typeof TemplateDetails>;

/** Chủ tài khoản đã đăng nhập tạo thêm cửa hàng từ mẫu. */
/** `importSample`: chép nội dung mẫu vào cửa hàng mới; không gửi thì có chép. */
export const NewShopInput = z.object({ shopName: ShortText.min(1, 'Nhập tên cửa hàng'), templateSlug: TemplateSlug, importSample: z.boolean().optional() }).strict();
export type NewShopInput = z.infer<typeof NewShopInput>;

/**
 * Đổi mẫu cho cửa hàng đang có (S169). `revision` là bản nháp người dùng đang nhìn thấy.
 * `clearOld`: gỡ nội dung đang có. `importSample`: thêm dữ liệu demo của mẫu.
 * Cả hai chỉ đổi bản xem trước; khách thấy khi xuất bản.
 */
export const SwitchTemplateInput = z.object({ revision: z.number().int(), templateSlug: TemplateSlug, clearOld: z.boolean().optional(), importSample: z.boolean().optional() }).strict();
export type SwitchTemplateInput = z.infer<typeof SwitchTemplateInput>;

/** Nội dung chờ xuất bản sau khi đổi mẫu. */
export interface StagedCounts {
  /** Mục demo sẽ có khi xuất bản. */
  add: number;
  /** Mục cũ sẽ gỡ khi xuất bản. */
  remove: number;
}

/** Số mục nội dung còn dùng ảnh mẫu cũ, và số mục vừa được đổi ảnh. */
export interface SampleImagesStatus {
  outdated: number;
}
export interface SampleImagesResult {
  updated: number;
}

/** Số ngày chủ shop còn khôi phục được cửa hàng đã xóa (S170). */
export const SHOP_RESTORE_DAYS = 30;

export const DeleteShopInput = z
  .object({
    name: z.string().max(200),
    password: z.string().min(1).max(200),
    /** Xóa hẳn ngay, không giữ 30 ngày để khôi phục (S176). */
    permanent: z.boolean().optional(),
  })
  .strict();
export type DeleteShopInput = z.infer<typeof DeleteShopInput>;

/** So tên người dùng gõ lại với tên cửa hàng: bỏ qua hoa thường, khoảng trắng thừa, cách ghép dấu. */
export function sameShopName(typed: string, name: string): boolean {
  const norm = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
  return norm(typed) === norm(name);
}

export interface DeletedShop {
  id: string;
  name: string;
  deletedAt: string;
  restoreUntil: string;
}

/** Kết quả khi xóa hẳn: không còn gì để khôi phục. */
export interface PurgedShop {
  id: string;
  name: string;
  purged: true;
}
