import { SepayWebhook, extractOrderCodes, hashWebhookKey, parseVnDateTime, sepayQrUrl, verifyApiKeyHeader } from './sepay';

/** Mẫu payload theo tài liệu SePay. */
const sample = {
  id: 92704,
  gateway: 'Vietcombank',
  transactionDate: '2026-11-04 14:02:37',
  accountNumber: '0000099999',
  subAccount: '',
  code: null,
  content: 'NGUYEN VAN A chuyen tien DH7K3D2Q',
  transferType: 'in',
  transferAmount: 2277000,
  accumulated: 19077000,
  referenceCode: '',
  description: '',
};

describe('SepayWebhook', () => {
  it('chuẩn hóa payload theo tài liệu', () => {
    expect(SepayWebhook.parse(sample)).toEqual({
      providerTxnId: '92704',
      accountNumber: '0000099999',
      subAccount: null,
      direction: 'in',
      amount: 2277000,
      content: 'NGUYEN VAN A chuyen tien DH7K3D2Q',
      referenceCode: null,
      code: null,
      transactionAt: new Date('2026-11-04T07:02:37.000Z'),
    });
    expect(SepayWebhook.parse({ ...sample, transferAmount: '19689000.00' }).amount).toBe(19_689_000);
  });

  it.each([
    ['tiền lẻ', { transferAmount: 1000.5 }],
    ['tiền âm', { transferAmount: -5 }],
    ['chiều lạ', { transferType: 'refund' }],
    ['ngày sai dạng', { transactionDate: '04/11/2026 14:02' }],
    ['ngày không có thật', { transactionDate: '2026-02-30 10:00:00' }],
    ['số tài khoản ngắn', { accountNumber: '12' }],
    ['thiếu id', { id: undefined }],
  ])('từ chối %s', (_name, patch) => {
    expect(SepayWebhook.safeParse({ ...sample, ...patch }).success).toBe(false);
  });

  it('hiểu giờ là giờ Việt Nam', () => {
    expect(parseVnDateTime('2027-01-01 00:00:00')!.toISOString()).toBe('2026-12-31T17:00:00.000Z');
  });
});

describe('verifyApiKeyHeader', () => {
  const hash = hashWebhookKey('test-key-123456789012345');
  it('nhận "Apikey <khóa>"', () => {
    expect(verifyApiKeyHeader('Apikey test-key-123456789012345', hash)).toBe(true);
  });
  it.each([undefined, '', 'Bearer test-key-123456789012345', 'Apikey wrong', 'Apikey', 'test-key-123456789012345'])('từ chối %p', (header) => {
    expect(verifyApiKeyHeader(header, hash)).toBe(false);
  });
});

describe('extractOrderCodes', () => {
  it.each([
    ['DH7K3D2Q', ['DH-7K3D2Q']],
    ['thanh toan dh-7k3d2q', ['DH-7K3D2Q']],
    ['NGUYENVANADH7K3D2Q', ['DH-7K3D2Q']],
    ['DH 7K3 D2Q', ['DH-7K3D2Q']],
    ['DH7K3D2Q DH8M4F6R', ['DH-7K3D2Q', 'DH-8M4F6R']],
    ['khong co ma', []],
    ['DH7K3D0Q', []],
  ])('tìm mã trong %p', (content, expected) => {
    expect(extractOrderCodes(content)).toEqual(expected);
  });

  it('xem cả mã SePay đã nhận diện', () => {
    expect(extractOrderCodes('chuyen khoan', 'DH8M4F6R')).toEqual(['DH-8M4F6R']);
  });
});

describe('sepayQrUrl', () => {
  it('mã hóa ngân hàng, tài khoản, số tiền, nội dung', () => {
    const url = new URL(sepayQrUrl('MBBank', '0000099999', 450000, 'DH7K3D2Q'));
    expect(url.origin + url.pathname).toBe('https://qr.sepay.vn/img');
    expect(Object.fromEntries(url.searchParams)).toEqual({ acc: '0000099999', bank: 'MBBank', amount: '450000', des: 'DH7K3D2Q' });
  });
});
