import { z } from 'zod';

/** S345: tra cứu hồ sơ. Cơ quan nhập hồ sơ, người dân tra bằng mã biên nhận và 4 số cuối điện thoại. */
export const DOSSIER_STATUSES = ['received', 'processing', 'supplement', 'ready', 'returned', 'rejected'] as const;
export const DossierStatus = z.enum(DOSSIER_STATUSES);
export type DossierStatus = z.infer<typeof DossierStatus>;

/** Cùng một từ ở Portal và Mini App. */
export const DOSSIER_STATUS_LABELS: Record<DossierStatus, string> = {
  received: 'Đã tiếp nhận',
  processing: 'Đang giải quyết',
  supplement: 'Cần bổ sung',
  ready: 'Có kết quả',
  returned: 'Đã trả kết quả',
  rejected: 'Không giải quyết',
};

/** Người dân cần biết phải mang gì hoặc vì sao, nên hai trạng thái này bắt buộc có lời nhắn. */
export const DOSSIER_NOTE_REQUIRED: readonly DossierStatus[] = ['supplement', 'rejected'];

/** Chưa có kết quả: quá ngày hẹn trả thì Portal báo "Trễ hẹn". */
export const DOSSIER_OPEN_STATUSES: readonly DossierStatus[] = ['received', 'processing', 'supplement'];

export const DOSSIER_CODE_PATTERN = /^[A-Z0-9][A-Z0-9./_-]{2,39}$/;

/** "h56 . 241221-0001 " và "H56.241221-0001" là một mã: bỏ khoảng trắng, viết hoa. */
export function normalizeReceiptCode(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

const receiptCode = z.string().transform(normalizeReceiptCode).pipe(
  z.string()
    .min(1, 'Nhập mã biên nhận')
    .regex(DOSSIER_CODE_PATTERN, 'Mã biên nhận gồm 3–40 chữ hoặc số, có thể có dấu . - / _'),
);
const phoneLast4 = z.string().trim().regex(/^[0-9]{4}$/, 'Nhập đúng 4 số cuối điện thoại');
const day = z.iso.date({ error: 'Chọn ngày' });
const optionalText = (max: number, message: string) =>
  z.string().trim().max(max, message).nullish().transform((value) => value || null);

export const DossierLookupInput = z.object({ code: receiptCode, phoneLast4 }).strict();
export type DossierLookupInput = z.input<typeof DossierLookupInput>;

export const DossierInput = z.object({
  code: receiptCode,
  procedureName: z.string().trim().min(1, 'Nhập tên thủ tục').max(200, 'Tên thủ tục tối đa 200 ký tự'),
  receivedOn: day,
  dueOn: day.nullish().transform((value) => value ?? null),
  status: DossierStatus.default('received'),
  note: optionalText(500, 'Lời nhắn tối đa 500 ký tự'),
  applicantName: optionalText(80, 'Tên người nộp tối đa 80 ký tự'),
  phoneLast4,
}).strict().superRefine((value, ctx) => {
  if (value.dueOn && value.dueOn < value.receivedOn) {
    ctx.addIssue({ code: 'custom', path: ['dueOn'], message: 'Ngày hẹn trả không được trước ngày nhận' });
  }
  if (DOSSIER_NOTE_REQUIRED.includes(value.status) && !value.note) {
    ctx.addIssue({
      code: 'custom', path: ['note'],
      message: value.status === 'supplement' ? 'Ghi rõ người dân cần bổ sung giấy tờ gì' : 'Ghi rõ lý do không giải quyết',
    });
  }
});
export type DossierInput = z.input<typeof DossierInput>;

/** Người dân thấy (POST /v1/public/dossiers/lookup). Không có tên người nộp, không có số điện thoại. */
export const DossierLookupResult = z.object({
  code: z.string(),
  procedureName: z.string(),
  status: DossierStatus,
  receivedOn: z.string(),
  dueOn: z.string().nullable(),
  note: z.string().nullable(),
  updatedAt: z.string(),
});
export type DossierLookupResult = z.infer<typeof DossierLookupResult>;

/** Cơ quan thấy trên Portal (GET /v1/manage/dossiers). */
export type ManageDossier = DossierLookupResult & {
  id: string;
  applicantName: string | null;
  phoneLast4: string;
  createdAt: string;
};

export interface DossierImportIssue {
  line: number | null;
  column?: string;
  message: string;
}

/** Kết quả nhập file hồ sơ. `applied` chỉ true khi đã ghi và không có lỗi nào. */
export interface DossierImportResult {
  applied: boolean;
  created: number;
  updated: number;
  unchanged: number;
  ignoredColumns: string[];
  errors: DossierImportIssue[];
}

export const DOSSIER_IMPORT_MAX_ROWS = 500;
