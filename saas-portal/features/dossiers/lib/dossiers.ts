/** Chữ, kiểm nhập và dữ liệu cho trang Hồ sơ (S345). Mã thuần, có test. */
import {
  DOSSIER_NOTE_REQUIRED, DOSSIER_OPEN_STATUSES, DOSSIER_STATUSES, DOSSIER_STATUS_LABELS, DossierInput,
  type DossierImportResult, type DossierStatus, type ManageDossier,
} from '@saas/schema';

export const STATUS_FILTERS: { value: DossierStatus | ''; label: string }[] = [
  { value: '', label: 'Tất cả' },
  ...DOSSIER_STATUSES.map((s) => ({ value: s, label: DOSSIER_STATUS_LABELS[s] })),
];

/** Một câu giải thích dưới mỗi lựa chọn trạng thái trong biểu mẫu. */
export const STATUS_HELP: Record<DossierStatus, string> = {
  received: 'Vừa nhận, chưa xử lý',
  processing: 'Đang thẩm định, chờ ký',
  supplement: 'Người dân cần mang thêm giấy tờ',
  ready: 'Mời người dân đến nhận',
  returned: 'Người dân đã nhận kết quả',
  rejected: 'Kèm lý do cho người dân',
};

export type DossierForm = {
  code: string;
  procedureName: string;
  receivedOn: string;
  dueOn: string;
  status: DossierStatus;
  note: string;
  applicantName: string;
  phoneLast4: string;
};
export type DossierField = keyof DossierForm;
export type DossierErrors = Partial<Record<DossierField, string>>;

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD (ô chọn ngày cần dạng này). */
export function todayVN(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

export const emptyForm = (today = todayVN()): DossierForm => ({
  code: '', procedureName: '', receivedOn: today, dueOn: '', status: 'received', note: '', applicantName: '', phoneLast4: '',
});

export const formOf = (d: ManageDossier): DossierForm => ({
  code: d.code, procedureName: d.procedureName, receivedOn: d.receivedOn, dueOn: d.dueOn ?? '', status: d.status,
  note: d.note ?? '', applicantName: d.applicantName ?? '', phoneLast4: d.phoneLast4,
});

export const sameForm = (a: DossierForm, b: DossierForm) => (Object.keys(a) as DossierField[]).every((k) => a[k].trim() === b[k].trim());

export const toInput = (f: DossierForm) => ({
  code: f.code, procedureName: f.procedureName, receivedOn: f.receivedOn, dueOn: f.dueOn || null, status: f.status,
  note: f.note.trim() || null, applicantName: f.applicantName.trim() || null, phoneLast4: f.phoneLast4,
});

/** Kiểm bằng đúng luật của máy chủ; mỗi ô một câu, ô đầu tiên có lỗi là chỗ cần đưa người dùng tới. */
export function checkForm(f: DossierForm): DossierErrors {
  const r = DossierInput.safeParse(toInput(f));
  if (r.success) return {};
  const out: DossierErrors = {};
  for (const issue of r.error.issues) {
    const field = issue.path[0] as DossierField | undefined;
    if (field && field in f && !out[field]) out[field] = field === 'receivedOn' ? 'Chọn ngày nhận hồ sơ' : field === 'dueOn' && issue.code !== 'custom' ? 'Chọn ngày hẹn trả hoặc để trống' : issue.message;
  }
  return out;
}

export const FIELD_ORDER: DossierField[] = ['code', 'procedureName', 'receivedOn', 'dueOn', 'status', 'note', 'applicantName', 'phoneLast4'];

export const noteLabel = (status: DossierStatus) =>
  status === 'supplement' ? 'Giấy tờ cần bổ sung' : status === 'rejected' ? 'Lý do không giải quyết' : 'Lời nhắn cho người dân';
export const noteRequired = (status: DossierStatus) => DOSSIER_NOTE_REQUIRED.includes(status);

/** Quá ngày hẹn trả mà chưa có kết quả. */
export const isLate = (d: Pick<ManageDossier, 'status' | 'dueOn'>, today = todayVN()) =>
  !!d.dueOn && d.dueOn < today && DOSSIER_OPEN_STATUSES.includes(d.status);

export const viDate = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

export const emptyDossiers = (status: DossierStatus | '', q: string) =>
  q.trim()
    ? `Không có hồ sơ nào khớp “${q.trim()}”${status ? ` ở mục “${DOSSIER_STATUS_LABELS[status]}”` : ''}.`
    : status
      ? `Không có hồ sơ nào ở mục “${DOSSIER_STATUS_LABELS[status]}”.`
      : 'Chưa có hồ sơ. Bấm “Thêm hồ sơ” hoặc thêm nhiều hồ sơ từ file Excel để người dân tra cứu.';

/** File mẫu. BOM + ";" để Excel tiếng Việt mở đúng cột. */
export const SAMPLE_CSV =
  '﻿Mã biên nhận;Tên thủ tục;Ngày nhận;Ngày hẹn trả;Trạng thái;Số điện thoại;Người nộp;Ghi chú\r\n' +
  'H56.241221-0001;Cấp bản sao trích lục khai sinh;21/12/2026;24/12/2026;Đang giải quyết;0912345678;Nguyễn Văn An;\r\n' +
  'H56.241221-0002;Chứng thực chữ ký;21/12/2026;;Cần bổ sung;0987654321;Trần Thị Bình;Mang thêm bản chính CCCD\r\n';

export function importSummary(r: DossierImportResult): string {
  const parts: string[] = [];
  if (r.created) parts.push(`${r.applied ? 'thêm' : 'sẽ thêm'} ${r.created} hồ sơ`);
  if (r.updated) parts.push(`${r.applied ? 'cập nhật' : 'sẽ cập nhật'} ${r.updated} hồ sơ`);
  if (r.unchanged) parts.push(`${r.unchanged} hồ sơ giữ nguyên`);
  return parts.length ? parts[0]!.replace(/^./, (c) => c.toUpperCase()) + parts.slice(1).map((p) => `, ${p}`).join('') + '.' : 'Không có hồ sơ nào để nhập.';
}

export const importButton = (r: DossierImportResult) => {
  const n = r.created + r.updated;
  return n ? `Nhập ${n} hồ sơ` : 'Nhập hồ sơ';
};
