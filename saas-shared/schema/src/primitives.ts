import { z } from 'zod';

export const HexColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'Màu phải ở dạng #RRGGBB hoặc #RRGGBBAA');

/** Ảnh chỉ nhận https (CDN của nền tảng ở production, dùng cho URL nhập tay từ ngoài). */
export const ImageUrl = z
  .string()
  .max(2048)
  .regex(/^https:\/\/[^\s]+$/, 'Ảnh phải là đường dẫn https');

/**
 * URL ảnh nội bộ: nhận cả http (API local dev) và https (production CDN).
 * Dùng cho các thuộc tính ảnh của khối được upload qua image picker – S27.
 */
export const MediaUrl = z
  .string()
  .max(2048)
  .regex(/^https?:\/\/[^\s]+$/, 'Ảnh phải là đường dẫn http hoặc https');

export const ShortText = z.string().trim().max(120);
export const LongText = z.string().trim().max(500);

/**
 * Các trang hệ thống mà runtime hỗ trợ. Thêm trang mới = thay đổi tính năng
 * → cần build runtime mới và Zalo thẩm định (ADR-001 D2).
 */
export const SYSTEM_PAGES = [
  'home',
  'products',
  'services',
  'news',
  'cart',
  'account',
  'promotions',
  'branches',
  'orders',
  'about',
  // S337: phản ánh, kiến nghị. Runtime v1 chưa được Zalo duyệt lần nào nên gộp vào v1 (tiền lệ miniChat).
  'feedback',
  // S345: tra cứu hồ sơ, gộp vào v1 cùng lý do.
  'lookup',
] as const;
export const SystemPage = z.enum(SYSTEM_PAGES);
export type SystemPage = z.infer<typeof SystemPage>;

/**
 * Liên kết trong app. KHÔNG có liên kết ra website ngoài:
 * điều khoản Zalo cấm điều hướng người dùng ra ngoài (P1 Đ.8.2(j), ADR-001).
 */
export const Link = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('page'), page: SystemPage }),
  z.object({ kind: z.literal('product'), id: z.uuid() }),
  z.object({ kind: z.literal('service'), id: z.uuid() }),
  z.object({ kind: z.literal('category'), id: z.uuid() }),
  z.object({ kind: z.literal('post'), id: z.uuid() }),
  z.object({ kind: z.literal('follow_oa') }),
  z.object({ kind: z.literal('chat_oa') }),
  z.strictObject({ kind: z.literal('call') }),
]);
export type Link = z.infer<typeof Link>;

/**
 * Bộ icon dựng sẵn trong runtime (SVG tự vẽ, không tải từ ngoài).
 * Chủ shop chọn icon có sẵn hoặc tải ảnh riêng (iconUrl).
 */
export const BUILTIN_ICONS = [
  'home', 'grid', 'chat', 'cart', 'user', 'sparkle', 'drop', 'hand', 'leaf', 'zap', 'message',
  'calendar', 'clipboard', 'gift', 'tag', 'star', 'shield', 'award', 'headset', 'pin', 'news',
  'percent', 'bag', 'crown', 'clock', 'heart', 'search',
] as const;
export const BuiltinIcon = z.enum(BUILTIN_ICONS);
export type BuiltinIcon = z.infer<typeof BuiltinIcon>;

/** Đổ bóng theo mức, không nhận CSS tự do. */
export const ShadowLevel = z.enum(['none', 'sm', 'md', 'lg']);
export type ShadowLevel = z.infer<typeof ShadowLevel>;

