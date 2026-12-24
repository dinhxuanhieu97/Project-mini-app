import type { ManageVoucher } from '@saas/schema';
import { createFormat } from '../../../lib/i18n/format';
import { translator } from '../../../lib/i18n/messages';
import { bigDiscount, emptyForm, formOf, previewVoucher, readForm as read, suggestCode, summaryText, type VoucherForm } from './vouchers';

const t = translator('vi', 'vouchers');
const f = createFormat('vi');
const NOW = Date.parse('2026-12-14T01:00:00Z');
const form = (over: Partial<VoucherForm> = {}): VoucherForm => ({ ...emptyForm(NOW), value: '20', code: 'lan 20', ...over });
const readForm = (over: Partial<VoucherForm> = {}, saved?: ManageVoucher) => read(form(over), t, f, saved, NOW);

const saved: ManageVoucher = {
  id: 'v1', code: 'LAN20', name: '', type: 'percent', value: 20, maxDiscount: 50000, minSubtotal: 199000, startsAt: '2026-12-01T01:00:42.123Z', endsAt: '2026-12-10T16:59:00.000Z',
  totalLimit: null, perCustomerLimit: 1, listed: true, style: 'solid', status: 'ended', used: 3, saved: 90000, locked: true,
};

describe('biểu mẫu mã giảm giá', () => {
  it('mặc định bắt đầu từ bây giờ theo giờ Việt Nam, chạy 30 ngày; điền mức giảm và mã là đủ', () => {
    const { body, errors } = readForm();
    expect(errors).toEqual({});
    expect(body).toEqual({
      type: 'percent', value: 20, maxDiscount: null, minSubtotal: 0, code: 'LAN20', name: '', startsAt: '2026-12-14T08:00:00+07:00', endsAt: '2027-01-13T23:59:00+07:00',
      totalLimit: null, perCustomerLimit: 1, listed: true, style: 'stub',
    });
  });

  it('nhận số tiền viết có dấu chấm và chữ đ; số của kiểu giảm khác thì bỏ', () => {
    expect(readForm({ type: 'amount', value: '50.000đ', maxDiscount: 'abc', minSubtotal: '199.000' })).toMatchObject({ errors: {}, body: { value: 50000, maxDiscount: null, minSubtotal: 199000 } });
    expect(readForm({ type: 'freeship', value: '999' })).toMatchObject({ errors: {}, body: { value: 0 } });
  });

  it('sai ô nào báo đúng ô đó', () => {
    expect(readForm({ value: '' }).errors).toEqual({ value: 'Nhập phần trăm từ 1 tới 100' });
    expect(readForm({ value: '120' }).errors).toEqual({ value: 'Nhập phần trăm từ 1 tới 100' });
    expect(readForm({ maxDiscount: '0' }).errors).toEqual({ maxDiscount: 'Nhập số lớn hơn 0, hoặc để trống nếu không giới hạn' });
    expect(readForm({ code: '' }).errors).toEqual({ code: 'Nhập mã, hoặc bấm Tạo mã giúp tôi' });
    expect(readForm({ code: 'ƯU ĐÃI' }).errors).toEqual({ code: 'Mã gồm 4–20 chữ cái không dấu và số' });
    expect(readForm({ endDate: '2026-12-13' }).errors).toEqual({ endDate: 'Kết thúc phải sau lúc bắt đầu' });
    expect(readForm({ startDate: '2026-12-01', endDate: '2026-12-13' }).errors).toEqual({ endDate: 'Thời gian kết thúc đã qua' });
    expect(readForm({ totalLimit: 'x', perCustomerLimit: '' }).errors).toEqual({ totalLimit: 'Nhập số từ 1 tới 1.000.000', perCustomerLimit: 'Nhập số từ 1 tới 99' });
  });

  it('sửa mã cũ: giờ không đổi thì gửi đúng giờ cũ, không báo đã qua; số lượt không dưới số đã dùng', () => {
    const same = read(formOf(saved, f), t, f, saved, NOW);
    expect(same.errors).toEqual({});
    expect(same.body).toMatchObject({ startsAt: saved.startsAt, endsAt: saved.endsAt, maxDiscount: 50000, style: 'solid' });
    expect(read({ ...formOf(saved, f), totalLimit: '2' }, t, f, saved, NOW).errors).toEqual({ totalLimit: 'Đã có 3 lượt dùng, nhập số bằng hoặc lớn hơn' });
  });
});

it('câu tóm tắt theo từng kiểu; đang nhập sai thì không có', () => {
  const say = (over: Partial<VoucherForm>) => summaryText(readForm(over), t, f);
  expect(say({ maxDiscount: '50000', minSubtotal: '199000' })).toBe('Giảm 20%, tối đa 50.000đ, cho đơn từ 199.000đ.');
  expect(say({ type: 'amount', value: '30000' })).toBe('Giảm 30.000đ, cho mọi đơn hàng.');
  expect(say({ type: 'freeship', minSubtotal: '100000' })).toBe('Miễn phí giao, cho đơn từ 100.000đ.');
  expect(say({ value: '' })).toBeUndefined();
});

it('hỏi lại khi giảm từ một nửa trở lên ở đơn nhỏ nhất dùng được', () => {
  const terms = { type: 'percent' as const, value: 80, maxDiscount: null, minSubtotal: 0 };
  expect(bigDiscount(terms)).toEqual({ goods: 200000, pay: 40000 });
  expect(bigDiscount({ ...terms, value: 49 })).toBeUndefined();
  expect(bigDiscount({ ...terms, maxDiscount: 50000 })).toBeUndefined();
  expect(bigDiscount({ ...terms, type: 'amount', value: 50000, minSubtotal: 99000 })).toEqual({ goods: 99000, pay: 49000 });
  expect(bigDiscount({ ...terms, type: 'amount', value: 50000, minSubtotal: 199000 })).toBeUndefined();
  expect(bigDiscount({ ...terms, type: 'amount', value: 50000 })).toEqual({ goods: 50000, pay: 0 });
  expect(bigDiscount({ ...terms, type: 'freeship', value: 0 })).toBeUndefined();
});

it('mã gợi ý luôn đúng dạng; mã ẩn không lộ mức giảm', () => {
  const pick = () => 0;
  expect(suggestCode({ type: 'percent', value: '20', hidden: false }, pick)).toBe('GIAM20AA');
  expect(suggestCode({ type: 'amount', value: '50.000', hidden: false }, pick)).toBe('GIAM50KAA');
  expect(suggestCode({ type: 'amount', value: 'abc', hidden: false }, pick)).toBe('GIAMAA');
  expect(suggestCode({ type: 'freeship', value: '', hidden: false }, pick)).toBe('FREESHIPAA');
  expect(suggestCode({ type: 'percent', value: '20', hidden: true }, pick)).toBe('AAAAAAAA');
  expect(readForm({ code: suggestCode({ type: 'percent', value: '100', hidden: false }) }).errors).toEqual({});
});

it('vé xem trước chịu được biểu mẫu đang nhập dở', () => {
  expect(previewVoucher(readForm({ value: 'x', code: '', endDate: '' }))).toMatchObject({ code: '····', value: 0, minSubtotal: 0, endsAt: expect.any(String) });
});
