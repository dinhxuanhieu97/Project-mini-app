import { z } from 'zod';
import { BuiltinIcon, HexColor, ImageUrl, MediaUrl, Link, LongText, ShadowLevel, ShortText } from './primitives';

/** Kiểu dáng chung cho mọi khối (style tokens, không đổi tính năng). */
const BlockStyle = z
  .object({
    titleColor: HexColor.optional(),
    accentColor: HexColor.optional(),
    background: HexColor.optional(),
    showBorder: z.boolean().optional(),
    showShadow: z.boolean().optional(),
    // Khung khối: không có mặc định, để trống thì theo biến thể.
    backgroundTo: HexColor.optional(),
    backgroundImage: MediaUrl.optional(),
    radius: z.number().int().min(0).max(32).optional(),
    margin: z.number().int().min(0).max(24).optional(),
    padding: z.number().int().min(0).max(24).optional(),
    shadow: ShadowLevel.optional(),
  })
  .strict();

const SectionHeading = {
  title: ShortText,
  hideTitle: z.boolean().default(false),
  hideSeeAll: z.boolean().default(false),
};

/** Nguồn dữ liệu lấy từ CMS qua Public API, không nhập cứng nội dung vào khối. */
const ListSource = z
  .object({
    kind: z.enum(['latest', 'featured', 'category']),
    categoryId: z.uuid().optional(),
    limit: z.number().int().min(1).max(20).default(8),
  })
  .strict()
  .refine((s) => s.kind !== 'category' || !!s.categoryId, {
    message: 'Nguồn "category" cần categoryId',
    path: ['categoryId'],
  });

/**
 * Sổ đăng ký khối: loại → { biến thể hợp lệ, schema thuộc tính }.
 * Thêm loại khối mới = thay đổi tính năng (ADR-001 D2), phải tăng RUNTIME_CAPABILITIES.
 */
export const BLOCK_DEFINITIONS = {
  header: {
    group: 'Header',
    variants: ['h1', 'h2', 'h3', 'h4', 'h5'],
    props: z
      .object({
        title: ShortText.min(1),
        subtitle: ShortText.optional(),
        logoUrl: MediaUrl.optional(),
        verified: z.boolean().default(false),
        showSearch: z.boolean().default(true),
        searchPlaceholder: ShortText.default('Bạn đang tìm gì?'),
        style: BlockStyle.optional(),
      })
      .strict(),
  },
  banner: {
    group: 'Banner',
    variants: ['16:9', '2:3', '1:1', '3:1', '16:9-peek'],
    props: z
      .object({
        source: z.literal('banners').default('banners'),
        autoplay: z.boolean().default(true),
        intervalMs: z.number().int().min(2000).max(15000).default(4000),
        style: BlockStyle.optional(),
      })
      .strict(),
  },
  quick_actions: {
    group: 'Thao tác nhanh',
    variants: ['icon-square', 'icon-circle', 'icon-plain', 'image-labeled', 'card-horizontal', 'scroll', 'feature'],
    props: z
      .object({
        columns: z.union([z.literal(3), z.literal(4), z.literal(5)]).default(4),
        items: z
          .array(
            z
              .object({
                label: ShortText.min(1).max(30),
                icon: BuiltinIcon.optional(),
                iconUrl: MediaUrl.optional(),
                link: Link,
                hidden: z.boolean().default(false),
              })
              .strict(),
          )
          .min(1)
          .max(16),
        style: BlockStyle.optional(),
      })
      .strict(),
  },
  category_grid: {
    group: 'Danh mục',
    variants: ['grid', 'scroll', 'chips', 'image-cards'],
    props: z.object({ ...SectionHeading, limit: z.number().int().min(1).max(20).default(8), style: BlockStyle.optional() }).strict(),
  },
  product_grid: {
    group: 'Sản phẩm',
    variants: ['grid-2', 'scroll', 'list', 'grid-3', 'feature'],
    props: z.object({ ...SectionHeading, source: ListSource, showSold: z.boolean().default(true), style: BlockStyle.optional() }).strict(),
  },
  service_grid: {
    group: 'Dịch vụ',
    variants: ['grid-2', 'scroll', 'list'],
    props: z.object({ ...SectionHeading, source: ListSource, showRating: z.boolean().default(true), style: BlockStyle.optional() }).strict(),
  },
  promotion: {
    group: 'Ưu đãi',
    variants: ['cards', 'vouchers', 'ticket'],
    props: z.object({ ...SectionHeading, limit: z.number().int().min(1).max(10).default(5), style: BlockStyle.optional() }).strict(),
  },
  cta_oa: {
    group: 'CTA',
    variants: ['card', 'follow', 'chat'],
    props: z
      .object({
        title: ShortText.min(1),
        subtitle: ShortText.default('Official Account'),
        logoUrl: MediaUrl.optional(),
        action: z.enum(['follow', 'chat']).default('follow'),
        description: LongText.optional(),
        buttonLabel: ShortText.min(1).max(30),
        style: BlockStyle.optional(),
      })
      .strict(),
  },
  news: {
    group: 'Tin tức',
    variants: ['list', 'cards', 'feature'],
    props: z.object({ ...SectionHeading, limit: z.number().int().min(1).max(10).default(5), style: BlockStyle.optional() }).strict(),
  },
  benefits: {
    group: 'Lợi ích & cam kết',
    variants: ['row', 'grid'],
    props: z
      .object({
        items: z
          .array(
            z
              .object({ title: ShortText.min(1), description: ShortText.optional(), icon: BuiltinIcon.optional(), iconUrl: MediaUrl.optional() })
              .strict(),
          )
          .min(1)
          .max(6),
        style: BlockStyle.optional(),
      })
      .strict(),
  },
  partners: {
    group: 'Đối tác',
    variants: ['row', 'grid'],
    props: z
      .object({
        title: ShortText,
        hideTitle: z.boolean().default(false),
        items: z
          .array(z.object({ name: ShortText.min(1), imageUrl: MediaUrl.optional() }).strict())
          .min(1)
          .max(12),
        style: BlockStyle.optional(),
      })
      .strict(),
  },
  cta: {
    group: 'Kêu gọi',
    variants: ['card', 'banner'],
    props: z
      .object({
        title: ShortText.min(1),
        subtitle: ShortText.optional(),
        imageUrl: MediaUrl.optional(),
        buttonLabel: ShortText.min(1).max(30),
        link: Link,
        style: BlockStyle.optional(),
      })
      .strict(),
  },
  membership: {
    group: 'Thẻ thành viên',
    variants: ['card', 'compact'],
    props: z
      .object({
        title: ShortText.min(1).default('Thẻ thành viên'),
        subtitle: ShortText.default('Tích điểm · Nhận ưu đãi'),
        style: BlockStyle.optional(),
      })
      .strict(),
  },
} as const;

export type BlockType = keyof typeof BLOCK_DEFINITIONS;
export const BLOCK_TYPES = Object.keys(BLOCK_DEFINITIONS) as BlockType[];

/** Khối ở dạng thô: chưa kiểm props theo loại (kiểm ở validateAppConfig). */
export const RawBlock = z
  .object({
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/, 'id khối chỉ gồm chữ, số, _ và -'),
    type: z.string().min(1).max(40),
    variant: z.string().min(1).max(40),
    hidden: z.boolean().default(false),
    props: z.record(z.string(), z.unknown()),
  })
  .strict();
export type RawBlock = z.infer<typeof RawBlock>;

export function isBlockType(t: string): t is BlockType {
  return Object.prototype.hasOwnProperty.call(BLOCK_DEFINITIONS, t);
}

/** Props đã kiểm tra (đã điền mặc định) của từng loại khối — dùng cho component React. */
export type BlockProps<K extends BlockType> = z.output<(typeof BLOCK_DEFINITIONS)[K]['props']>;
