import { z } from 'zod';
import { Link, LongText, ShortText } from './primitives';
import { PublicVoucher } from './voucher';

/** Loại nội dung CMS. Thêm loại mới cần thêm migration (CHECK trên content_items.kind). */
export const CONTENT_KINDS = ['banner', 'service', 'promotion', 'post', 'category', 'product', 'branch'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

export const MAX_GALLERY = 5;
/** Số biến thể (cỡ, màu, vị...) tối đa của một sản phẩm. */
export const MAX_VARIANTS = 20;

const Price = z.number().int().min(0).max(1_000_000_000);

/** Một lựa chọn của sản phẩm (ví dụ "Size M", "Chai 50ml"), có giá riêng. Mã cố định để đơn và giỏ nhớ đúng lựa chọn dù đổi tên. */
export const ProductVariant = z.object({ id: z.uuid(), name: ShortText.min(1).max(40), price: Price }).strict();
export type ProductVariant = z.infer<typeof ProductVariant>;

/** Biến thể công khai: giống ProductVariant. */
export const PublicVariant = ProductVariant;

/** Số điện thoại cửa hàng công khai: di động, bàn hoặc tổng đài. */
const ShopPhone = z.string().regex(/^\+?\d[\d .-]{4,18}\d$/, 'Số điện thoại không hợp lệ');

/** Thông tin giới thiệu của cửa hàng, hiện ở trang Giới thiệu. */
/** Mã Zalo OA (dãy số) để nút Quan tâm OA / Chat với OA gọi zmp-sdk (S100). */
export const ZaloOaId = z.string().regex(/^\d{5,25}$/, 'Mã OA là dãy số trong trang quản lý Zalo OA');

export const ShopProfile = z
  .object({ intro: z.string().max(2000).optional(), phone: ShopPhone.optional(), hours: ShortText.max(120).optional(), logoId: z.uuid().optional(), zaloOaId: ZaloOaId.optional(), contactOnly: z.boolean().optional() })
  .strict();
export type ShopProfile = z.infer<typeof ShopProfile>;

/** Thân `PUT /manage/profile`: hồ sơ, kèm tên cửa hàng khi đổi. Tên nằm ở `merchants`, không lưu vào hồ sơ. */
export const ShopProfileInput = ShopProfile.extend({ shopName: z.string().trim().min(1, 'Nhập tên cửa hàng').max(120).optional() });
export type ShopProfileInput = z.infer<typeof ShopProfileInput>;

/** Trường riêng của từng loại. Liên kết dùng Link nên không trỏ được ra website ngoài. */
export const CONTENT_DATA = {
  // Không có liên kết bản đồ: Mini App không được dẫn khách ra website ngoài (ADR-001).
  branch: z.object({ address: ShortText.min(1), phone: ShopPhone.optional(), hours: ShortText.max(120).optional() }).strict(),
  banner: z.object({ subtitle: ShortText.optional(), link: Link.optional() }).strict(),
  // Không có điểm đánh giá/lượt dùng: hai số đó phải đến từ dữ liệu khách thật, không cho tự nhập.
  service: z
    .object({
      price: Price,
      originalPrice: Price.optional(),
      sessions: z.number().int().min(1).max(100).optional(),
      durationMin: z.number().int().min(5).max(1440).optional(),
    })
    .strict()
    .refine((s) => s.originalPrice === undefined || s.originalPrice >= s.price, {
      message: 'Giá gốc không được thấp hơn giá bán',
      path: ['originalPrice'],
    }),
  promotion: z
    .object({
      label: ShortText.optional(),
      highlight: ShortText.min(1).max(30),
      note: ShortText.optional(),
      ctaLabel: ShortText.min(1).max(20),
      link: Link,
    })
    .strict(),
  post: z.object({ tag: ShortText.max(30).optional(), body: z.string().max(20000).optional(), publishedAt: z.iso.date() }).strict(),
  // Danh mục cha nằm ở parentId của ContentInput (có khóa ngoại), không nằm trong data.
  category: z.object({}).strict(),
  // Không có số đã bán/đánh giá: phải đến từ đơn hàng thật.
  product: z
    .object({
      /** Sản phẩm có biến thể thì để trống: giá lấy theo biến thể rẻ nhất (hiện "từ ..."), và không dùng `unit`. */
      price: Price.optional(),
      originalPrice: Price.optional(),
      unit: ShortText.max(30).optional(),
      description: z.string().max(5000).optional(),
      featured: z.boolean().default(false),
      /** Ảnh phụ (id ảnh đã tải lên); ảnh chính là imageId. */
      gallery: z.array(z.uuid()).max(MAX_GALLERY).default([]),
      variants: z.array(ProductVariant).max(MAX_VARIANTS).default([]),
    })
    .strict()
    .superRefine((s, ctx) => {
      const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
      if (s.variants.length === 0) {
        if (s.price === undefined) issue('price', 'Nhập giá bán');
        else if (s.originalPrice !== undefined && s.originalPrice < s.price) issue('originalPrice', 'Giá gốc không được thấp hơn giá bán');
        return;
      }
      if (s.originalPrice !== undefined) issue('originalPrice', 'Giá gốc chỉ dùng cho sản phẩm không có biến thể');
      const names = s.variants.map((v) => v.name.trim().toLowerCase());
      if (new Set(names).size !== names.length) issue('variants', 'Tên các biến thể không được trùng nhau');
      if (new Set(s.variants.map((v) => v.id)).size !== s.variants.length) issue('variants', 'Mã biến thể bị trùng');
    })
    // Giá hiển thị của sản phẩm có biến thể luôn là giá thấp nhất, nên danh sách, lọc và CSV không phải biết về biến thể.
    .transform((s) => ({
      ...s,
      price: s.variants.length ? Math.min(...s.variants.map((v) => v.price)) : (s.price as number),
      // Biến thể thay cho "Quy cách": giữ cả hai sẽ thành "Chai 250ml (Chai 500ml)" trên đơn.
      unit: s.variants.length ? undefined : s.unit,
    })),
} as const;

export const MAX_STOCK = 1_000_000;
const STOCK_RANGE = 'Số còn phải là số nguyên từ 0 tới 1.000.000';

/**
 * Ghi tồn kho của một sản phẩm (S194). `variantId` null là sản phẩm không có biến thể.
 * `seen` là số chủ shop đang thấy khi sửa (null: chưa theo dõi). Khác số thật thì API từ chối, trừ khi `quantity` bằng `seen` (không sửa).
 */
export const StockInput = z.discriminatedUnion('track', [
  z.object({ track: z.literal(false) }).strict(),
  z
    .object({
      track: z.literal(true),
      levels: z
        .array(
          z
            .object({
              variantId: z.uuid().nullable(),
              quantity: z.number(STOCK_RANGE).int(STOCK_RANGE).min(0, STOCK_RANGE).max(MAX_STOCK, STOCK_RANGE),
              seen: z.number().int().min(0).nullable(),
            })
            .strict(),
        )
        .min(1)
        .max(MAX_VARIANTS)
        .refine((ls) => new Set(ls.map((l) => l.variantId)).size === ls.length, 'Một lựa chọn chỉ có một số còn'),
    })
    .strict(),
]);
export type StockInput = z.infer<typeof StockInput>;
/** Số còn bán được của một sản phẩm hoặc một biến thể. */
export interface StockLevel {
  variantId: string | null;
  quantity: number;
}

/** Đang bán, bản nháp (chỉ cửa hàng thấy), thùng rác (khôi phục được). */
export const PRODUCT_STATUSES = ['published', 'draft', 'trash'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export const ProductStatusInput = z.object({ status: z.enum(PRODUCT_STATUSES) }).strict();

export const ContentInput = z
  .object({
    title: ShortText.min(1),
    data: z.record(z.string(), z.unknown()),
    imageId: z.uuid().nullable().default(null),
    /** Chỉ dùng cho danh mục (danh mục cha) và sản phẩm (danh mục chứa). */
    parentId: z.uuid().nullable().default(null),
    sortOrder: z.number().int().min(0).max(100000).default(0),
    visible: z.boolean().default(true),
    /** Chỉ dùng cho sản phẩm. Không gửi thì giữ nguyên tồn kho. */
    stock: StockInput.optional(),
  })
  .strict();

const WebUrl = z.url({ protocol: /^https?$/ });
/** Chủ shop nhận lại thông tin đã lưu kèm địa chỉ ảnh logo. */
export type ManageProfile = ShopProfile & { logoUrl?: string };
/** Khách nhận địa chỉ ảnh, không nhận mã ảnh. */
export const PublicProfile = ShopProfile.omit({ logoId: true, contactOnly: true }).extend({ logoUrl: WebUrl.optional() });

const Base = { id: z.uuid(), imageUrl: WebUrl.optional() };

/**
 * Số còn cho khách, cắt ở MAX_QUANTITY để không lộ tồn thật; vắng = không theo dõi.
 * Số của biến thể nằm ở trường riêng: `PublicVariant` kiểm chặt nên thêm trường vào đó thì Mini App bản cũ bỏ cả gói nội dung.
 */
const PublicStock = { stock: z.number().int().min(0).optional(), variantStock: z.record(z.string(), z.number().int().min(0)).optional() };

/** Hình dạng Public API trả cho Mini App; runtime kiểm lại trước khi vẽ. */
export const PublicContent = z.object({
  branches: z
    .array(z.object({ ...Base, name: z.string(), address: z.string(), phone: ShopPhone.optional(), hours: z.string().optional() }))
    .default([]),
  profile: PublicProfile.default({}),
  /** Shop chỉ nhận liên hệ: Mini App ẩn giá, không cho đặt hàng (S508). Nằm ngoài `profile` vì `profile` kiểm chặt: Mini App bản cũ gặp trường lạ ở đó thì bỏ cả gói nội dung. */
  contactOnly: z.boolean().optional(),
  banners: z.array(z.object({ ...Base, title: z.string(), subtitle: z.string().optional(), link: Link.optional() })),
  services: z.array(
    z.object({
      ...Base,
      name: z.string(),
      price: Price,
      originalPrice: Price.optional(),
      sessions: z.number().optional(),
      durationMin: z.number().optional(),
    }),
  ),
  promotions: z.array(
    z.object({
      ...Base,
      title: z.string(),
      label: z.string().optional(),
      highlight: z.string(),
      note: z.string().optional(),
      ctaLabel: z.string(),
      link: Link,
    }),
  ),
  news: z.array(z.object({ ...Base, title: z.string(), tag: z.string().optional(), publishedAt: z.iso.date() })),
  categories: z.array(z.object({ ...Base, name: z.string(), parentId: z.uuid().optional() })).default([]),
  products: z
    .array(
      z.object({
        ...Base,
        name: z.string(),
        price: Price,
        originalPrice: Price.optional(),
        unit: z.string().optional(),
        categoryId: z.uuid().optional(),
        featured: z.boolean(),
        createdAt: z.iso.datetime(),
        /** Có biến thể thì `price` là giá thấp nhất. */
        variants: z.array(PublicVariant).default([]),
        ...PublicStock,
      }),
    )
    .default([]),
  /** Mã giảm giá đang dùng được, không gồm mã ẩn. Mini App bản cũ bỏ qua trường này. */
  vouchers: z.array(PublicVoucher).default([]),
});
export type PublicContent = z.infer<typeof PublicContent>;

/** Một bài viết cho trang đọc bài (nội dung không gửi kèm danh sách). */
export const PublicPost = z.object({
  ...Base,
  title: z.string(),
  tag: z.string().optional(),
  publishedAt: z.iso.date(),
  body: z.string().optional(),
});
export type PublicPost = z.infer<typeof PublicPost>;

/** Chi tiết một sản phẩm cho trang chi tiết (mô tả và ảnh phụ không gửi kèm danh sách). */
export const PublicProduct = z.object({
  ...Base,
  name: z.string(),
  price: Price,
  originalPrice: Price.optional(),
  unit: z.string().optional(),
  categoryId: z.uuid().optional(),
  description: z.string().optional(),
  variants: z.array(PublicVariant).default([]),
  ...PublicStock,
  /** Ảnh chính đứng đầu, rồi tới ảnh phụ. */
  images: z.array(WebUrl),
});
export type PublicProduct = z.infer<typeof PublicProduct>;

/** Một lỗi khi nhập CSV sản phẩm; `line` null là lỗi chung của file. */
export interface ProductImportIssue {
  line: number | null;
  column?: string;
  message: string;
}

/** Kết quả nhập CSV sản phẩm. `applied` chỉ true khi đã ghi và không có lỗi nào. */
export interface ProductImportResult {
  applied: boolean;
  created: number;
  updated: number;
  unchanged: number;
  categoriesCreated: string[];
  ignoredColumns: string[];
  errors: ProductImportIssue[];
}
