import { invoiceRef, normalizeTaxCode, todayVn, validateBilling, vatText, type BillingProfile } from './billing';

const base: BillingProfile = { buyerType: 'company', taxCode: '0312345678', legalName: 'Công ty A', address: 'Q1', email: 'a@b.vn' };

describe('thông tin hóa đơn', () => {
  it('kiểm mã số thuế và các ô bắt buộc', () => {
    expect(validateBilling(base)).toEqual({});
    expect(validateBilling({ ...base, taxCode: '0312 345 678-001' })).toEqual({});
    expect(validateBilling({ ...base, taxCode: '012345678901' })).toEqual({});
    expect(validateBilling({ ...base, taxCode: '12345' }).taxCode).toBeDefined();
    expect(validateBilling({ ...base, taxCode: '' }).taxCode).toBe('Doanh nghiệp cần mã số thuế.');
    expect(validateBilling({ ...base, buyerType: 'personal', taxCode: '' })).toEqual({});
    expect(Object.keys(validateBilling({ ...base, legalName: ' ', address: '', email: 'x' }))).toEqual(['legalName', 'address', 'email']);
    expect(normalizeTaxCode(' 0312 345 678 ')).toBe('0312345678');
  });
  it('nhãn thuế và ngày theo giờ Việt Nam', () => {
    expect(vatText(10)).toBe('VAT 10%');
    expect(vatText(null)).toBe('Không chịu thuế');
    expect(invoiceRef('1C26TAA', '1', '2026-12-06')).toBe(`số 1, ký hiệu 1C26TAA, ngày ${new Date('2026-12-06T00:00:00').toLocaleDateString('vi-VN')}`);
    expect(todayVn(new Date('2026-12-06T18:30:00Z'))).toBe('2026-12-07');
  });
});
