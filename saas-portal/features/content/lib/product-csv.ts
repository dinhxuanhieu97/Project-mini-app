/** Chữ và dữ liệu cho màn nhập/xuất CSV sản phẩm. Mã thuần, có test. */
import type { ProductImportIssue, ProductImportResult } from '@saas/schema';

/** File mẫu cho người chưa có bảng giá. BOM + ";" để Excel tiếng Việt mở đúng. */
export const SAMPLE_CSV =
  '﻿Tên sản phẩm;Danh mục;Giá bán;Giá gốc;Đơn vị;Nổi bật;Hiển thị;Thứ tự;Mô tả\r\n' +
  'Sữa rửa mặt dịu nhẹ;Chăm sóc da > Làm sạch;189000;229000;Tuýp 120ml;Có;Có;1;Làm sạch nhẹ, không khô da\r\n' +
  'Dầu gội thảo dược;Tóc và cơ thể;145000;;Chai 500ml;Không;Có;2;\r\n';

export const MAX_SHOWN_ERRORS = 20;

const list = (xs: string[]) => xs.join(', ');

/** Câu tóm tắt kết quả: "Sẽ thêm…" khi xem trước, "Đã thêm…" sau khi nhập. */
export function importSummary(r: ProductImportResult): string {
  const parts: string[] = [];
  if (r.created) parts.push(`${r.applied ? 'thêm' : 'sẽ thêm'} ${r.created} sản phẩm`);
  if (r.updated) parts.push(`${r.applied ? 'cập nhật' : 'sẽ cập nhật'} ${r.updated} sản phẩm`);
  if (r.unchanged) parts.push(`${r.unchanged} sản phẩm giữ nguyên`);
  let text = parts.length ? parts[0]!.replace(/^./, (c) => c.toUpperCase()) + parts.slice(1).map((p) => `, ${p}`).join('') + '.' : 'Không có sản phẩm nào để nhập.';
  if (r.categoriesCreated.length) text += ` ${r.applied ? 'Đã tạo' : 'Sẽ tạo'} danh mục: ${list(r.categoriesCreated)}.`;
  return text;
}

export function issueText(i: ProductImportIssue): string {
  const where = i.line === null ? '' : `Dòng ${i.line}${i.column ? ` · ${i.column}` : ''}: `;
  return `${where}${i.message}`;
}

/** Lỗi hiển thị (có giới hạn) và số lỗi còn lại. */
export function shownErrors(errors: ProductImportIssue[]) {
  return { shown: errors.slice(0, MAX_SHOWN_ERRORS).map(issueText), more: Math.max(0, errors.length - MAX_SHOWN_ERRORS) };
}

export const ignoredText = (cols: string[]) => (cols.length ? `Bỏ qua cột không nhận ra: ${list(cols)}.` : '');
