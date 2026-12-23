/** Chữ và dữ liệu cho màn nhập/xuất CSV sản phẩm. Mã thuần, có test. */
import type { ProductImportIssue, ProductImportResult } from '@saas/schema';
import type { T } from '../../../lib/i18n/messages';

/** File mẫu cho người chưa có bảng giá, luôn tiếng Việt vì API đọc tên cột tiếng Việt. BOM + ";" để Excel tiếng Việt mở đúng. */
export const SAMPLE_CSV =
  '﻿Tên sản phẩm;Danh mục;Giá bán;Giá gốc;Đơn vị;Nổi bật;Hiển thị;Thứ tự;Mô tả\r\n' +
  'Sữa rửa mặt dịu nhẹ;Chăm sóc da > Làm sạch;189000;229000;Tuýp 120ml;Có;Có;1;Làm sạch nhẹ, không khô da\r\n' +
  'Dầu gội thảo dược;Tóc và cơ thể;145000;;Chai 500ml;Không;Có;2;\r\n';

export const MAX_SHOWN_ERRORS = 20;

/** Ghép các vế thành một câu, chữ đầu viết hoa. Dùng chung với nhập hồ sơ. */
export const sentence = (parts: string[], t: T<'content'>) => parts.join(t('csv.comma')).replace(/^./, (c) => c.toUpperCase()) + t('csv.end');

/** Câu tóm tắt kết quả: "Sẽ thêm…" khi xem trước, "Đã thêm…" sau khi nhập. */
export function importSummary(r: ProductImportResult, t: T<'content'>): string {
  const parts: string[] = [];
  if (r.created) parts.push(t(r.applied ? 'csv.added' : 'csv.willAdd', { n: r.created }));
  if (r.updated) parts.push(t(r.applied ? 'csv.updated' : 'csv.willUpdate', { n: r.updated }));
  if (r.unchanged) parts.push(t('csv.unchanged', { n: r.unchanged }));
  const text = parts.length ? sentence(parts, t) : t('csv.nothing');
  return r.categoriesCreated.length ? `${text} ${t(r.applied ? 'csv.createdCategories' : 'csv.willCreateCategories', { names: r.categoriesCreated.join(', ') })}` : text;
}

export function issueText(i: ProductImportIssue, t: T<'content'>): string {
  if (i.line === null) return i.message;
  const line = String(i.line);
  return i.column ? t('csv.cell', { line, column: i.column, message: i.message }) : t('csv.line', { line, message: i.message });
}

/** Lỗi hiển thị (có giới hạn) và số lỗi còn lại. */
export function shownErrors(errors: ProductImportIssue[], t: T<'content'>) {
  return { shown: errors.slice(0, MAX_SHOWN_ERRORS).map((i) => issueText(i, t)), more: Math.max(0, errors.length - MAX_SHOWN_ERRORS) };
}

export const ignoredText = (cols: string[], t: T<'content'>) => (cols.length ? t('csv.ignored', { columns: cols.join(', ') }) : '');
