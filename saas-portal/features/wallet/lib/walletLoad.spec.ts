import { initialWallet, walletLoad, walletQr } from './walletLoad';

const start = initialWallet('500.000');
const data = {
  balance: 10, creditVnd: 1000, topupCode: 'NAP1', emailVerified: true, ledger: [],
  topup: { bankCode: 'A', accountNumber: '1', accountName: 'A', content: 'NAP1', qrUrl: 'qr500' },
};
const ready = walletLoad(start, { type: 'success', request: start.request, data });
const changed = walletLoad(ready, { type: 'edit', input: '200000' });

describe('S609 QR nạp ví', () => {
  it('ẩn ngay khi đổi tiền, giữ số dư khi lỗi và hiện mã mới khi thử lại thành công', () => {
    expect(walletQr(ready)).toBe('qr500');
    expect(walletQr(changed)).toBeUndefined();
    const failed = walletLoad(changed, { type: 'failure', request: changed.request, error: Error() });
    expect(walletQr(failed)).toBeUndefined();
    expect(failed.data?.balance).toBe(10);
    const retry = walletLoad(failed, { type: 'recheck' });
    expect(retry.request.amount).toBe(200000);
    const success = walletLoad(retry, {
      type: 'success', request: retry.request, data: { ...data, topup: { ...data.topup, qrUrl: 'qr200' } },
    });
    expect(walletQr(success)).toBe('qr200');
    expect(success.error).toBeUndefined();
    expect(walletLoad(success, { type: 'failure', request: changed.request, error: Error() })).toBe(success);
  });

  it('bỏ phản hồi chậm khi kiểm tra lại, đổi tiền rồi quay về và đổi shop cùng số tiền', () => {
    const manual = walletLoad(changed, { type: 'recheck' });
    const back = walletLoad(manual, { type: 'edit', input: '500000' });
    const otherShop = initialWallet('500000');
    for (const [current, old] of [[manual, changed], [back, manual], [back, start], [otherShop, back]] as const) {
      expect(walletQr(current)).toBeUndefined();
      expect(walletLoad(current, { type: 'success', request: old.request, data })).toBe(current);
      expect(walletLoad(current, { type: 'failure', request: old.request, error: Error() })).toBe(current);
    }
  });

  it.each(['', '999'])('ẩn QR cả sau phản hồi khi nhập "%s"', (input) => {
    const next = walletLoad(ready, { type: 'edit', input });
    expect(walletQr(walletLoad(next, { type: 'success', request: next.request, data }))).toBeUndefined();
  });
});
