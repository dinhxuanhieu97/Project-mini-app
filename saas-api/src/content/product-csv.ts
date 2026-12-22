/** Đọc và ghi CSV sản phẩm. Mã thuần, không đụng DB. */

export const CSV_MAX_ROWS = 500;
export const CSV_MAX_CHARS = 400_000;

/** Cột của file xuất, theo thứ tự. Khi nhập, tên cột được nhận không phân biệt hoa thường và dấu. */
export const PRODUCT_COLUMNS = [
  { key: 'title', label: 'Tên sản phẩm', alias: ['ten', 'ten san pham', 'san pham'] },
  { key: 'category', label: 'Danh mục', alias: ['danh muc', 'nhom'] },
  { key: 'price', label: 'Giá bán', alias: ['gia ban', 'gia'] },
  { key: 'originalPrice', label: 'Giá gốc', alias: ['gia goc', 'gia niem yet'] },
  { key: 'unit', label: 'Đơn vị', alias: ['don vi', 'quy cach'] },
  { key: 'featured', label: 'Nổi bật', alias: ['noi bat'] },
  { key: 'visible', label: 'Hiển thị', alias: ['hien thi', 'dang ban'] },
  { key: 'sortOrder', label: 'Thứ tự', alias: ['thu tu', 'stt'] },
  { key: 'description', label: 'Mô tả', alias: ['mo ta'] },
] as const;
export type ColumnKey = (typeof PRODUCT_COLUMNS)[number]['key'];

export const columnLabel = (key: ColumnKey) => PRODUCT_COLUMNS.find((c) => c.key === key)!.label;

/** Chữ thường, bỏ dấu, gom khoảng trắng: "Giá  Bán" và "gia ban" là một. */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const DELIMITERS = [';', ',', '\t'] as const;

/** Dấu phân cách theo dòng đầu (Excel tiếng Việt lưu bằng ";", Google Sheets và Excel Mỹ bằng ","). */
function detectDelimiter(text: string): string {
  let best = ';';
  let bestCount = -1;
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  for (const d of DELIMITERS) {
    let inQuotes = false;
    let n = 0;
    for (const ch of firstLine) {
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === d && !inQuotes) n++;
    }
    if (n > bestCount) {
      best = d;
      bestCount = n;
    }
  }
  return best;
}

/** Tách CSV theo RFC 4180: ô có ngoặc kép chứa được dấu phân cách và xuống dòng. Bỏ dòng trống hoàn toàn. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, '');
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c.trim() !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') inQuotes = true;
    else if (ch === delimiter) endCell();
    else if (ch === '\n') endRow();
    else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
    } else cell += ch;
  }
  if (cell !== '' || row.length) endRow();
  return rows;
}

/** Ô bắt đầu bằng = + - @ bị Excel hiểu là công thức. Thêm dấu ' phía trước, như hướng dẫn của OWASP. */
const FORMULA = /^[=+\-@\t\r]/;
const unescapeCell = (s: string) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);

/** Một ô CSV: chặn công thức Excel, bọc ngoặc kép khi cần. */
export function cell(value: string | number): string {
  let s = String(value);
  if (FORMULA.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface ExportRow {
  title: string;
  category: string;
  price: number;
  originalPrice?: number;
  unit?: string;
  featured: boolean;
  visible: boolean;
  sortOrder: number;
  description?: string;
}

/** Có BOM để Excel đọc đúng tiếng Việt; dấu ";" để Excel tiếng Việt tự tách cột. */
export function formatCsv(rows: ExportRow[]): string {
  const lines = [PRODUCT_COLUMNS.map((c) => c.label).join(';')];
  for (const r of rows) {
    lines.push(
      [
        cell(r.title),
        cell(r.category),
        cell(r.price),
        cell(r.originalPrice ?? ''),
        cell(r.unit ?? ''),
        cell(r.featured ? 'Có' : 'Không'),
        cell(r.visible ? 'Có' : 'Không'),
        cell(r.sortOrder),
        cell(r.description ?? ''),
      ].join(';'),
    );
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}

export interface ParsedRow {
  /** Số dòng trong file (dòng tiêu đề là 1). */
  line: number;
  cells: Partial<Record<ColumnKey, string>>;
}

export interface ParsedCsv {
  columns: ColumnKey[];
  rows: ParsedRow[];
  /** Lỗi chung của file (thiếu cột bắt buộc, quá nhiều dòng...). */
  errors: string[];
  /** Tên cột không nhận ra, để báo cho người dùng biết chúng bị bỏ qua. */
  ignored: string[];
}

export function readProductCsv(text: string): ParsedCsv {
  const out: ParsedCsv = { columns: [], rows: [], errors: [], ignored: [] };
  const table = parseCsv(text);
  if (table.length === 0) {
    out.errors.push('File trống.');
    return out;
  }
  const header = table[0]!;
  const index = new Map<ColumnKey, number>();
  header.forEach((h, i) => {
    const name = fold(h);
    if (!name) return;
    const col = PRODUCT_COLUMNS.find((c) => fold(c.label) === name || (c.alias as readonly string[]).includes(name));
    if (!col) out.ignored.push(h.trim());
    else if (index.has(col.key)) out.errors.push(`Cột “${col.label}” xuất hiện hai lần.`);
    else index.set(col.key, i);
  });
  out.columns = [...index.keys()];
  for (const required of ['title', 'price'] as const) {
    if (!index.has(required)) out.errors.push(`Thiếu cột “${columnLabel(required)}”.`);
  }
  if (table.length - 1 > CSV_MAX_ROWS) out.errors.push(`File có ${table.length - 1} dòng; tối đa ${CSV_MAX_ROWS} dòng mỗi lần nhập.`);
  if (out.errors.length) return out;
  for (const [i, raw] of table.slice(1).entries()) {
    const cells: ParsedRow['cells'] = {};
    for (const [key, at] of index) cells[key] = unescapeCell((raw[at] ?? '').trim());
    out.rows.push({ line: i + 2, cells });
  }
  return out;
}

/** "189.000", "189,000đ", "189000 VND" → 189000. null nếu không phải số nguyên đồng. */
export function parseMoney(s: string): number | null {
  const t = fold(s).replace(/(vnd|d)$/, '').replace(/[\s.,]/g, '');
  return /^\d{1,12}$/.test(t) ? Number(t) : null;
}

const YES = new Set(['co', 'x', '1', 'true', 'yes', 'y', 'dung', 'on']);
const NO = new Set(['khong', '0', 'false', 'no', 'n', 'sai', 'off']);

/** undefined = không hiểu giá trị. Ô trống = `empty`. */
export function parseBool(s: string, empty: boolean): boolean | undefined {
  const t = fold(s);
  if (t === '') return empty;
  if (YES.has(t)) return true;
  if (NO.has(t)) return false;
  return undefined;
}

/** "Chăm sóc da > Dưỡng ẩm" → ['Chăm sóc da', 'Dưỡng ẩm']. */
export function splitCategory(s: string): string[] {
  return s
    .split('>')
    .map((p) => p.trim())
    .filter(Boolean);
}
