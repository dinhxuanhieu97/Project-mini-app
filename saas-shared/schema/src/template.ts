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
}

/** Chủ tài khoản đã đăng nhập tạo thêm cửa hàng từ mẫu. */
export const NewShopInput = z.object({ shopName: ShortText.min(1, 'Nhập tên cửa hàng'), templateSlug: TemplateSlug }).strict();
export type NewShopInput = z.infer<typeof NewShopInput>;

/** Số mục nội dung còn dùng ảnh mẫu cũ, và số mục vừa được đổi ảnh. */
export interface SampleImagesStatus {
  outdated: number;
}
export interface SampleImagesResult {
  updated: number;
}

/** Số cửa hàng tối đa một tài khoản làm chủ. */
export const MAX_OWNED_SHOPS = 10;
