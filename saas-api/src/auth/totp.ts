// Chép từ PNTicket (apps/api/src/auth/totp.ts): base32, HOTP/TOTP. SecretBox dùng chung ở alerts/secret-box.ts.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/=+$/, '').replace(/\s/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export const TOTP_STEP_SECONDS = 30;

/** HOTP (RFC 4226) với HMAC-SHA1. */
export function hotp(secret: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', secret).update(msg).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const bin = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(bin).padStart(digits, '0');
}

export function newTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/**
 * Kiểm tra mã TOTP (RFC 6238, 30 giây, cho lệch ±1 bước). Trả về bước thời gian khớp, hoặc null.
 * Bước phải lớn hơn `lastStep` để không dùng lại cùng một mã.
 */
export function verifyTotp(secretB32: string, code: string, nowSeconds: number, lastStep: number | null): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const secret = base32Decode(secretB32);
  const current = Math.floor(nowSeconds / TOTP_STEP_SECONDS);
  for (const step of [current - 1, current, current + 1]) {
    if (lastStep !== null && step <= lastStep) continue;
    const expected = Buffer.from(hotp(secret, step));
    if (timingSafeEqual(expected, Buffer.from(code))) return step;
  }
  return null;
}

/** Mã TOTP hiện tại (dùng trong test và script). */
export function totpNow(secretB32: string, nowSeconds: number): string {
  return hotp(base32Decode(secretB32), Math.floor(nowSeconds / TOTP_STEP_SECONDS));
}

export function otpauthUri(secretB32: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/** Mã dự phòng dạng `xxxx-xxxx` (chữ thường + số, bỏ ký tự dễ nhầm). */
const RC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const RECOVERY_CODE = /^[a-z0-9]{4}-[a-z0-9]{4}$/;
export function newRecoveryCode(): string {
  const b = randomBytes(8);
  const s = [...b].map((x) => RC[x % RC.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}
export const recoveryHash = (code: string) => createHash('sha256').update(code.trim().toLowerCase()).digest('base64url');
