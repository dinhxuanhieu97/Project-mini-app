/** Khách hàng của cửa hàng (S192): tự có khi khách đặt đơn hoặc đặt lịch. Chỉ Manage API trả dữ liệu này. */
import { z } from 'zod';
import type { ManageBooking } from './booking';
import type { ManageOrder } from './order';
import type { Paged } from './paging';

export const MAX_CUSTOMER_TAGS = 10;
export const MAX_CUSTOMER_TAG_LENGTH = 30;
export const MAX_CUSTOMER_NOTE = 1000;

/** `new`: khách từ 30 ngày trở lại; `regular`: đã hoàn tất từ 2 lần; `lapsed`: quá 60 ngày chưa quay lại. */
export const CUSTOMER_TABS = ['all', 'new', 'regular', 'lapsed'] as const;
export const CustomerTab = z.enum(CUSTOMER_TABS);
export type CustomerTab = z.infer<typeof CustomerTab>;

export const CUSTOMER_NEW_DAYS = 30;
export const CUSTOMER_REGULAR_VISITS = 2;
export const CUSTOMER_LAPSED_DAYS = 60;

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Nhãn trùng (không phân biệt hoa thường) chỉ giữ cái đầu. */
const CustomerTags = z
  .array(
    z
      .string()
      .transform(oneLine)
      .pipe(z.string().min(1, 'Nhập tên nhãn').max(MAX_CUSTOMER_TAG_LENGTH, `Nhãn tối đa ${MAX_CUSTOMER_TAG_LENGTH} ký tự`)),
  )
  .transform((tags) => tags.filter((t, i) => tags.findIndex((x) => x.toLocaleLowerCase('vi') === t.toLocaleLowerCase('vi')) === i))
  .pipe(z.array(z.string()).max(MAX_CUSTOMER_TAGS, `Mỗi khách tối đa ${MAX_CUSTOMER_TAGS} nhãn`));

/** Gửi trường nào thì sửa trường đó: lưu ghi chú không ghi đè nhãn người khác vừa gắn. */
export const CustomerUpdate = z
  .object({
    note: z.string().trim().max(MAX_CUSTOMER_NOTE, `Ghi chú tối đa ${MAX_CUSTOMER_NOTE} ký tự`).optional(),
    tags: CustomerTags.optional(),
  })
  .strict()
  .refine((v) => v.note !== undefined || v.tags !== undefined, 'Chưa có gì để lưu');
export type CustomerUpdate = z.input<typeof CustomerUpdate>;

export interface CustomerSummary {
  id: string;
  name: string;
  /** Trống với khách chỉ có tài khoản Zalo (S198). */
  phone: string | null;
  tags: string[];
  /** Số đơn và lịch đã hoàn thành. */
  orderCount: number;
  bookingCount: number;
  /** Tiền của đơn và lịch đã hoàn thành. */
  spent: number;
  /** Lần đặt hoặc đến gần nhất, không tính lần đã hủy hay khách không đến. */
  lastAt: string | null;
}

export interface CustomerPage extends Paged<CustomerSummary> {
  /** Số khách mỗi mục, trong kết quả đang tìm. */
  counts: Record<CustomerTab, number>;
}

export interface CustomerDetail extends CustomerSummary {
  note: string;
  createdAt: string;
  /** Mới nhất lên đầu, tối đa CUSTOMER_HISTORY_LIMIT dòng mỗi loại; `orderTotal`, `bookingTotal` là số dòng thật có. */
  orders: ManageOrder[];
  orderTotal: number;
  bookings: ManageBooking[];
  bookingTotal: number;
}

export const CUSTOMER_HISTORY_LIMIT = 50;

export const CUSTOMER_SORTS = ['recent', 'spent', 'visits'] as const;
export const CustomerSort = z.enum(CUSTOMER_SORTS);
export type CustomerSort = z.infer<typeof CustomerSort>;
export const SortDir = z.enum(['desc', 'asc']);
export type SortDir = z.infer<typeof SortDir>;

/** Tiền từ đơn và lịch hoàn thành trong một tháng (giờ Việt Nam). Khách mới: tháng đó là tháng đầu tiên họ đặt. */
export interface CustomerRevenueMonth {
  month: string;
  fromNew: number;
  fromReturning: number;
}

/** Số liệu cả cửa hàng, không theo ô tìm hay mục đang lọc. */
export interface CustomerOverview {
  months: CustomerRevenueMonth[];
  last30: number;
  previous30: number;
  /** Khách lâu chưa quay lại, từng mua nhiều nhất đứng đầu. */
  callBack: CustomerSummary[];
}
