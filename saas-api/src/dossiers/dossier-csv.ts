/** Đọc file hồ sơ (CSV từ Excel hoặc Google Sheets). Mã thuần, không đụng DB. Dùng lại bộ tách CSV của sản phẩm. */
import {
  DOSSIER_IMPORT_MAX_ROWS, DOSSIER_STATUSES, DOSSIER_STATUS_LABELS, DossierInput, normalizeReceiptCode,
  type DossierImportIssue, type DossierStatus,
} from '@saas/schema';
import { fold, parseCsv } from '../content/product-csv';

export const DOSSIER_COLUMNS = [
  { key: 'code', label: 'Mã biên nhận', alias: ['ma', 'ma ho so', 'so bien nhan', 'ma so'] },
  { key: 'procedureName', label: 'Tên thủ tục', alias: ['thu tuc', 'ten ho so', 'ho so'] },
  { key: 'receivedOn', label: 'Ngày nhận', alias: ['ngay tiep nhan', 'ngay nop'] },
  { key: 'dueOn', label: 'Ngày hẹn trả', alias: ['hen tra', 'ngay tra', 'ngay hen tra ket qua'] },
  { key: 'status', label: 'Trạng thái', alias: ['tinh trang'] },
  { key: 'phone', label: 'Số điện thoại', alias: ['dien thoai', 'sdt', 'so dt', '4 so cuoi', '4 so cuoi dien thoai', '4 so cuoi sdt'] },
  { key: 'applicantName', label: 'Người nộp', alias: ['ten nguoi nop', 'ho ten', 'ho va ten', 'cong dan'] },
  { key: 'note', label: 'Ghi chú', alias: ['loi nhan', 'ghi chu cho nguoi dan'] },
] as const;
export type DossierColumn = (typeof DOSSIER_COLUMNS)[number]['key'];
const REQUIRED: DossierColumn[] = ['code', 'procedureName', 'receivedOn', 'phone'];

export const dossierColumnLabel = (key: DossierColumn) => DOSSIER_COLUMNS.find((c) => c.key === key)!.label;

/** Ô trong file đã đổi thành dữ liệu hồ sơ. Cột không có trong file thì không có khóa (giữ giá trị cũ khi cập nhật). */
export interface DossierRow {
  line: number;
  value: {
    code: string;
    procedureName: string;
    receivedOn: string;
    dueOn?: string | null;
    status?: DossierStatus;
    phoneLast4: string;
    applicantName?: string | null;
    note?: string | null;
  };
}

export interface ReadResult {
  rows: DossierRow[];
  errors: DossierImportIssue[];
  ignored: string[];
  columns: DossierColumn[];
}

const STATUS_BY_WORD = new Map<string, DossierStatus>(
  DOSSIER_STATUSES.flatMap((s) => [[fold(DOSSIER_STATUS_LABELS[s]), s], [s, s]] as [string, DossierStatus][]),
);

/** "21/12/2026", "1/2/2026", "21-12-2026", "2026-12-21" → "2026-12-21". null nếu không phải ngày có thật. */
export function parseDay(value: string): string | null {
  const s = value.trim();
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else {
    match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
    if (!match) return null;
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || y < 2000 || y > 2100) return null;
  return date.toISOString().slice(0, 10);
}

/** Số đầy đủ hoặc chỉ 4 số cuối đều được; Excel bỏ số 0 đầu cũng không sao. */
export function lastFour(value: string): string | null {
  const digits = value.replace(/[\s.()+-]/g, '');
  return /^\d{4,15}$/.test(digits) ? digits.slice(-4) : null;
}

const FIELD_COLUMN: Record<string, DossierColumn> = {
  code: 'code', procedureName: 'procedureName', receivedOn: 'receivedOn', dueOn: 'dueOn',
  status: 'status', phoneLast4: 'phone', applicantName: 'applicantName', note: 'note',
};

export function readDossierCsv(text: string): ReadResult {
  const out: ReadResult = { rows: [], errors: [], ignored: [], columns: [] };
  const table = parseCsv(text);
  if (table.length === 0) {
    out.errors.push({ line: null, message: 'File trống.' });
    return out;
  }
  const index = new Map<DossierColumn, number>();
  table[0]!.forEach((header, i) => {
    const name = fold(header);
    if (!name) return;
    const col = DOSSIER_COLUMNS.find((c) => fold(c.label) === name || (c.alias as readonly string[]).includes(name));
    if (!col) out.ignored.push(header.trim());
    else if (index.has(col.key)) out.errors.push({ line: null, message: `Cột “${col.label}” xuất hiện hai lần.` });
    else index.set(col.key, i);
  });
  out.columns = [...index.keys()];
  for (const key of REQUIRED) {
    if (!index.has(key)) out.errors.push({ line: null, message: `Thiếu cột “${dossierColumnLabel(key)}”.` });
  }
  if (table.length - 1 > DOSSIER_IMPORT_MAX_ROWS) {
    out.errors.push({ line: null, message: `File có ${table.length - 1} dòng; tối đa ${DOSSIER_IMPORT_MAX_ROWS} dòng mỗi lần nhập.` });
  }
  if (out.errors.length) return out;

  const seen = new Map<string, number>();
  for (const [i, raw] of table.slice(1).entries()) {
    const line = i + 2;
    const cell = (key: DossierColumn) => (index.has(key) ? (raw[index.get(key)!] ?? '').trim().replace(/^'(?=[=+\-@])/, '') : undefined);
    const issue = (key: DossierColumn, message: string) => out.errors.push({ line, column: dossierColumnLabel(key), message });
    const before = out.errors.length;

    // Báo trùng mã cả khi dòng còn lỗi khác, để sửa file một lần là đủ.
    const code = normalizeReceiptCode(cell('code') ?? '');
    if (code) {
      const dup = seen.get(code);
      if (dup) issue('code', `Mã này đã có ở dòng ${dup}.`);
      else seen.set(code, line);
    }
    const received = parseDay(cell('receivedOn')!);
    if (!received) issue('receivedOn', 'Ngày không đúng. Ghi theo dạng 21/12/2026.');
    const dueRaw = cell('dueOn');
    const due = dueRaw ? parseDay(dueRaw) : dueRaw === undefined ? undefined : null;
    if (dueRaw && !due) issue('dueOn', 'Ngày không đúng. Ghi theo dạng 24/12/2026.');
    const statusRaw = cell('status');
    const status = statusRaw ? STATUS_BY_WORD.get(fold(statusRaw)) : undefined;
    if (statusRaw && !status) issue('status', `Trạng thái chỉ nhận: ${DOSSIER_STATUSES.map((s) => DOSSIER_STATUS_LABELS[s]).join(', ')}.`);
    const phone = lastFour(cell('phone')!);
    if (!phone) issue('phone', 'Ghi số điện thoại của người nộp (ít nhất 4 số cuối).');
    if (out.errors.length > before) continue;

    const value: DossierRow['value'] = {
      code: cell('code')!, procedureName: cell('procedureName')!, receivedOn: received!, phoneLast4: phone!,
    };
    if (due !== undefined) value.dueOn = due;
    if (status) value.status = status;
    for (const key of ['applicantName', 'note'] as const) {
      const v = cell(key);
      if (v !== undefined) value[key] = v || null;
    }
    // Kiểm bằng đúng luật của biểu mẫu Portal; trạng thái trống coi như giữ nguyên hoặc "Đã tiếp nhận".
    const checked = DossierInput.safeParse({ ...value, status: value.status ?? 'received' });
    if (!checked.success) {
      for (const err of checked.error.issues) {
        const field = String(err.path[0] ?? 'code');
        issue(FIELD_COLUMN[field] ?? 'code', err.message);
      }
      continue;
    }
    value.code = checked.data.code;
    out.rows.push({ line, value });
  }
  return out;
}
