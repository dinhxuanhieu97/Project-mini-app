import { RECOVERY_CODE, base32Decode, base32Encode, hotp, newRecoveryCode, newTotpSecret, recoveryHash, totpNow, verifyTotp } from './totp';

describe('TOTP (RFC 4226 / 6238)', () => {
  // Vector của RFC 4226 phụ lục D: bí mật ASCII "12345678901234567890".
  const rfcSecret = Buffer.from('12345678901234567890');
  const b32 = base32Encode(rfcSecret);

  it('HOTP khớp vector RFC 4226', () => {
    expect([0, 1, 2, 3, 9].map((c) => hotp(rfcSecret, c))).toEqual(['755224', '287082', '359152', '969429', '520489']);
  });

  it('TOTP khớp vector RFC 6238 (SHA1, 8 chữ số rút về 6)', () => {
    // RFC 6238: T=59 → 94287082; 6 chữ số cuối là 287082.
    expect(totpNow(b32, 59)).toBe('287082');
    expect(totpNow(b32, 1111111109)).toBe('081804');
  });

  it('base32 đi hai chiều', () => {
    expect(base32Decode(b32).equals(rfcSecret)).toBe(true);
    expect(base32Decode(newTotpSecret())).toHaveLength(20);
  });

  it('nhận lệch ±1 bước, từ chối mã cũ hơn lastStep và mã sai dạng', () => {
    const now = 1_765_000_000;
    const step = Math.floor(now / 30);
    expect(verifyTotp(b32, hotp(rfcSecret, step), now, null)).toBe(step);
    expect(verifyTotp(b32, hotp(rfcSecret, step - 1), now, null)).toBe(step - 1);
    expect(verifyTotp(b32, hotp(rfcSecret, step + 1), now, null)).toBe(step + 1);
    expect(verifyTotp(b32, hotp(rfcSecret, step - 2), now, null)).toBeNull();
    expect(verifyTotp(b32, hotp(rfcSecret, step), now, step)).toBeNull();
    expect(verifyTotp(b32, '12345', now, null)).toBeNull();
    expect(verifyTotp(b32, 'abcdef', now, null)).toBeNull();
  });

  it('mã dự phòng đúng dạng, băm không phân biệt hoa thường và khoảng trắng', () => {
    const c = newRecoveryCode();
    expect(c).toMatch(RECOVERY_CODE);
    expect(recoveryHash(` ${c.toUpperCase()} `)).toBe(recoveryHash(c));
  });
});
