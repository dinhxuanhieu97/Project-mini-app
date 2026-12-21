import { z } from 'zod';

export const FEEDBACK_STATUSES = ['new', 'in_progress', 'answered', 'rejected'] as const;
export const FeedbackStatus = z.enum(FEEDBACK_STATUSES);
export type FeedbackStatus = z.infer<typeof FeedbackStatus>;

export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: 'Mới',
  in_progress: 'Đang xử lý',
  answered: 'Đã trả lời',
  rejected: 'Không xử lý',
};

export const FEEDBACK_TRANSITIONS: Record<FeedbackStatus, readonly FeedbackStatus[]> = {
  new: ['in_progress', 'answered', 'rejected'],
  in_progress: ['answered', 'rejected'],
  answered: ['answered'],
  rejected: ['rejected'],
};

export const DEFAULT_FEEDBACK_TOPICS = ['Góp ý', 'Phản ánh', 'Khác'] as const;
const topic = z.string().trim().min(1, 'Chọn chủ đề').max(80, 'Chủ đề tối đa 80 ký tự');
export const FeedbackSettings = z.object({
  enabled: z.boolean(),
  topics: z.array(topic).min(1, 'Nhập ít nhất một chủ đề').max(20, 'Tối đa 20 chủ đề')
    .refine((topics) => new Set(topics).size === topics.length, 'Danh sách có chủ đề bị trùng'),
}).strict();
export type FeedbackSettings = z.infer<typeof FeedbackSettings>;

export const FeedbackInput = z.object({
  clientRef: z.uuidv4().transform((value) => value.toLowerCase()),
  topic,
  content: z.string().trim().min(1, 'Nhập nội dung phản ánh').max(2000, 'Nội dung tối đa 2.000 ký tự'),
  imageIds: z.array(z.uuid().transform((value) => value.toLowerCase())).max(3, 'Chỉ gửi tối đa 3 ảnh')
    .refine((ids) => new Set(ids).size === ids.length, 'Danh sách ảnh bị trùng').default([]),
  customer: z.object({
    name: z.string().trim().min(1, 'Nhập họ tên').max(80, 'Họ tên tối đa 80 ký tự'),
    phone: z.string().trim().regex(/^0[0-9]{9}$/, 'Nhập số điện thoại 10 số, bắt đầu bằng 0'),
  }).strict(),
  consent: z.literal(true, { error: 'Cần đồng ý với chính sách dữ liệu trước khi gửi phản ánh' }),
}).strict();
export type FeedbackInput = z.input<typeof FeedbackInput>;

export const FeedbackUpdate = z.object({
  status: FeedbackStatus,
  reply: z.string().trim().max(2000, 'Câu trả lời tối đa 2.000 ký tự').optional(),
}).strict();

/** Phiếu người dân xem lại trong Mini App (GET /v1/public/feedback/:clientRef). Không có tên, SĐT. */
export const FeedbackReceipt = z.object({
  code: z.string(),
  topic: z.string(),
  content: z.string(),
  imageIds: z.array(z.string()),
  status: FeedbackStatus,
  reply: z.string().nullable(),
  createdAt: z.string(),
  repliedAt: z.string().nullable(),
});
export type FeedbackReceipt = z.infer<typeof FeedbackReceipt>;

/** Phiếu cơ quan xem trên Portal (GET /v1/manage/feedback). */
export type ManageFeedback = FeedbackReceipt & {
  id: string;
  updatedAt: string;
  customer: { name: string; phone: string };
};

export interface FeedbackSummary {
  newCount: number;
  latest?: { id: string; code: string; status: FeedbackStatus };
}

/** Ảnh phản ánh: cùng giới hạn 3 MB với kho ảnh (BR-033). */
export const FEEDBACK_MAX_IMAGES = 3;
export const FEEDBACK_IMAGE_MAX_BYTES = 3 * 1024 * 1024;
