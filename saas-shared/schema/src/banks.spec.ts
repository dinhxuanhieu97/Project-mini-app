import { BANKS, findBank, transferPrefix } from './banks';
import { PaymentAccountInput } from './payment';

describe('Danh sách ngân hàng', () => {
  it('nhận mã viết tắt và chữ hoa thường, mỗi mã chỉ thuộc một ngân hàng', () => {
    expect(['mb', ' MBBANK ', '970422'].map((c) => findBank(c)?.code)).toEqual(['MBBank', 'MBBank', 'MBBank']);
    expect(findBank('NganHangLa')).toBeUndefined();
    const all = BANKS.flatMap((b) => [...new Set([b.code, b.name, ...b.aliases].map((c) => c.toLowerCase()))]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('chỉ VietinBank cần chuỗi đầu nội dung', () => {
    expect([transferPrefix('ICB'), transferPrefix('MBBank'), transferPrefix('la')]).toEqual(['SEVQR ', '', '']);
  });

  it('tài khoản lưu về mã chuẩn; ngân hàng lạ hoặc số VA sai thì từ chối', () => {
    const input = { bankCode: 'vcb', accountNumber: '0000011111', accountName: 'SHOP', password: 'x' };
    expect(PaymentAccountInput.parse(input).bankCode).toBe('Vietcombank');
    expect(PaymentAccountInput.parse({ ...input, vaNumber: '' }).vaNumber).toBe('');
    expect(PaymentAccountInput.safeParse({ ...input, bankCode: 'La' }).error?.issues[0]?.message).toBe('Chọn ngân hàng trong danh sách');
    expect(PaymentAccountInput.safeParse({ ...input, vaNumber: 'a b' }).success).toBe(false);
  });
});
