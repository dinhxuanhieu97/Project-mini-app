/** File danh sách khách hàng để mở bằng Excel. Mã thuần, không đụng DB. */
import { vnDate, type CustomerSummary } from '@saas/schema';
import { cell } from '../content/product-csv';

export type CustomerExportRow = CustomerSummary & { note: string; createdAt: string };

const HEADER = ['Tên khách', 'Số điện thoại', 'Nhãn', 'Số đơn hoàn thành', 'Số lịch hoàn thành', 'Tổng đã mua', 'Lần gần nhất', 'Khách từ ngày', 'Ghi chú'];

/** "0901 234 567": có khoảng trắng thì Excel coi là chữ, không bỏ mất số 0 đầu. */
const phone = (p: string | null) => p?.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3') ?? '';
const day = (iso: string | null) => (iso ? vnDate(new Date(iso)).split('-').reverse().join('/') : '');

/** Có BOM để Excel đọc đúng tiếng Việt; dấu ";" để Excel tiếng Việt tự tách cột (như file sản phẩm). */
export function formatCustomers(rows: CustomerExportRow[]): string {
  const lines = rows.map((r) =>
    [r.name, phone(r.phone), r.tags.join(', '), r.orderCount, r.bookingCount, r.spent, day(r.lastAt), day(r.createdAt), r.note].map(cell).join(';'),
  );
  return `\ufeff${[HEADER.join(';'), ...lines].join('\r\n')}\r\n`;
}
