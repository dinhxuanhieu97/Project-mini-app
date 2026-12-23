/**
 * Ngân hàng shop chọn được làm nơi nhận tiền. `code` là tên ngân hàng trong địa chỉ ảnh QR của SePay (vietqr.app/banks.json).
 * `notice`: SePay báo tiền về cách nào, theo developer.sepay.vn/vi/sepay-webhooks/tai-khoan-ngan-hang, đọc ngày 23/12/2026.
 * - main: báo cả tiền chuyển thẳng vào số tài khoản.
 * - va: tài khoản cá nhân và hộ kinh doanh chỉ được báo tiền chuyển vào số tài khoản ảo (VA).
 * - maybe: tùy cách liên kết trên SePay, hoặc tài liệu SePay ghi chưa thống nhất (ACB).
 * - none: SePay chưa báo tiền; shop tự xem app ngân hàng rồi bấm "Đã nhận tiền".
 */
export type BankNotice = 'main' | 'va' | 'maybe' | 'none';
export interface Bank {
  code: string;
  name: string;
  notice: BankNotice;
  /** Mã khác của cùng ngân hàng, để nhận ra tài khoản lưu từ hồi còn gõ tay. */
  aliases: readonly string[];
}

const bank = (code: string, notice: BankNotice, aliases: string[], name = code): Bank => ({ code, name, notice, aliases });

export const BANKS: readonly Bank[] = [
  bank('MBBank', 'main', ['MB', '970422'], 'MB Bank'),
  bank('Vietcombank', 'va', ['VCB', '970436']),
  bank('VietinBank', 'main', ['ICB', 'CTG', '970415']),
  bank('BIDV', 'va', ['970418']),
  bank('ACB', 'maybe', ['970416']),
  bank('TPBank', 'main', ['TPB', '970423']),
  bank('VPBank', 'maybe', ['VPB', '970432']),
  bank('Sacombank', 'main', ['STB', '970403']),
  bank('MSB', 'va', ['970426']),
  bank('OCB', 'va', ['970448']),
  bank('KienLongBank', 'va', ['KLB', '970452']),
  bank('ShinhanBank', 'main', ['SHBVN', '970424'], 'Shinhan Bank'),
  bank('Techcombank', 'none', ['TCB', '970407']),
  bank('Agribank', 'none', ['VBA', '970405']),
  bank('VIB', 'none', ['970441']),
  bank('HDBank', 'none', ['HDB', '970437']),
  bank('SeABank', 'none', ['SEAB', '970440']),
  bank('LienVietPostBank', 'none', ['LPB', 'LPBank', '970449'], 'LPBank'),
  bank('Eximbank', 'none', ['EIB', '970431']),
  bank('ABBANK', 'none', ['ABB', '970425']),
  bank('BacABank', 'none', ['BAB', '970409'], 'Bac A Bank'),
  bank('VietCapitalBank', 'none', ['VCCB', 'BVBank', '970454'], 'BVBank'),
  bank('PublicBank', 'none', ['PBVN', '970439'], 'Public Bank'),
];

export function findBank(code: string): Bank | undefined {
  const wanted = code.trim().toLowerCase();
  return BANKS.find((b) => [b.code, b.name, ...b.aliases].some((c) => c.toLowerCase() === wanted));
}

/** Chuỗi ngân hàng bắt buộc có ở đầu nội dung chuyển khoản. Thiếu thì VietinBank không báo cho SePay. */
export const transferPrefix = (bankCode: string): string => (findBank(bankCode)?.code === 'VietinBank' ? 'SEVQR ' : '');
