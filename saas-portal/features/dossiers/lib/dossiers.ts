/** Chữ, kiểm nhập và dữ liệu cho trang Hồ sơ (S345). Mã thuần, có test. */
import {
  DOSSIER_NOTE_REQUIRED, DOSSIER_OPEN_STATUSES, DOSSIER_STATUSES, DossierInput,
  type DossierImportResult, type DossierStatus, type ManageDossier,
} from '@saas/schema';
import type { T } from '../../../lib/i18n/messages';
import { sentence } from '../../content/lib/product-csv';

type Text = T<'dossiers'>;

/** Rỗng = tất cả. */
export const STATUS_FILTERS: readonly (DossierStatus | '')[] = ['', ...DOSSIER_STATUSES];
export const filterLabel = (status: DossierStatus | '', t: Text) => (status ? t(`status.${status}`) : t('filter.all'));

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
export function checkForm(f: DossierForm, t: Text): DossierErrors {
  const r = DossierInput.safeParse(toInput(f));
  if (r.success) return {};
  const out: DossierErrors = {};
  for (const issue of r.error.issues) {
    const field = issue.path[0] as DossierField | undefined;
    if (field && field in f) out[field] ??= fieldError(field, f, issue.code === 'custom', t);
  }
  return out;
}

/** Ô đã sai theo luật máy chủ; câu báo tùy ô đang trống hay sai dạng. */
function fieldError(field: DossierField, f: DossierForm, custom: boolean, t: Text): string {
  switch (field) {
    case 'code':
      return t(f.code.trim() ? 'error.codeFormat' : 'error.code');
    case 'procedureName':
      return f.procedureName.trim() ? t('error.procedureLong', { max: 200 }) : t('error.procedure');
    case 'receivedOn':
      return t('error.received');
    case 'dueOn':
      return t(custom ? 'error.dueBefore' : 'error.due');
    case 'note':
      return custom ? t(f.status === 'supplement' ? 'error.supplement' : 'error.rejected') : t('error.noteLong', { max: 500 });
    case 'applicantName':
      return t('error.applicantLong', { max: 80 });
    case 'phoneLast4':
      return t('error.phone');
    case 'status':
      return t('error.status');
  }
}

export const FIELD_ORDER: DossierField[] = ['code', 'procedureName', 'receivedOn', 'dueOn', 'status', 'note', 'applicantName', 'phoneLast4'];

/** Nhóm câu của ô lời nhắn theo trạng thái. */
export const noteKind = (status: DossierStatus) => (status === 'supplement' || status === 'rejected' ? status : 'other');
export const noteRequired = (status: DossierStatus) => DOSSIER_NOTE_REQUIRED.includes(status);

/** Quá ngày hẹn trả mà chưa có kết quả. */
export const isLate = (d: Pick<ManageDossier, 'status' | 'dueOn'>, today = todayVN()) =>
  !!d.dueOn && d.dueOn < today && DOSSIER_OPEN_STATUSES.includes(d.status);

export function emptyDossiers(status: DossierStatus | '', search: string, t: Text): string {
  const q = search.trim();
  if (q) return status ? t('list.emptySearchFilter', { q, status: t(`status.${status}`) }) : t('list.emptySearch', { q });
  return status ? t('list.emptyFilter', { status: t(`status.${status}`) }) : t('list.empty');
}

/** File mẫu, luôn tiếng Việt vì API đọc tên cột tiếng Việt. BOM + ";" để Excel tiếng Việt mở đúng cột. */
export const SAMPLE_CSV =
  '﻿Mã biên nhận;Tên thủ tục;Ngày nhận;Ngày hẹn trả;Trạng thái;Số điện thoại;Người nộp;Ghi chú\r\n' +
  'H56.241221-0001;Cấp bản sao trích lục khai sinh;21/12/2026;24/12/2026;Đang giải quyết;0912345678;Nguyễn Văn An;\r\n' +
  'H56.241221-0002;Chứng thực chữ ký;21/12/2026;;Cần bổ sung;0987654321;Trần Thị Bình;Mang thêm bản chính CCCD\r\n';

export function importSummary(r: DossierImportResult, t: Text, content: T<'content'>): string {
  const parts: string[] = [];
  if (r.created) parts.push(t(r.applied ? 'import.added' : 'import.willAdd', { n: r.created }));
  if (r.updated) parts.push(t(r.applied ? 'import.updated' : 'import.willUpdate', { n: r.updated }));
  if (r.unchanged) parts.push(t('import.unchanged', { n: r.unchanged }));
  return parts.length ? sentence(parts, content) : t('import.nothing');
}

export const importButton = (r: DossierImportResult, t: Text) => {
  const n = r.created + r.updated;
  return n ? t('import.submit', { n }) : t('import.submitNone');
};
