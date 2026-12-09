// Rút gọn từ PNTicket: HS256, chỉ một thuật toán (chống tấn công đổi `alg`).
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface AccessClaims {
  sub: string; // user id
  sid: string; // auth_sessions.id — phiên phải còn hiệu lực (đăng xuất/xoay vòng thu hồi ngay)
  iat: number; // giây
  exp: number; // giây
}

const HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function signJwt(claims: AccessClaims, secret: string): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${HEADER}.${payload}.${sign(`${HEADER}.${payload}`, secret)}`;
}

/** Sai chữ ký, header, định dạng hoặc hết hạn → null. */
export function verifyJwt(token: string, secret: string, nowSeconds: number): AccessClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts as [string, string, string];
  if (header !== HEADER) return null;
  const expected = Buffer.from(sign(`${header}.${payload}`, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  let c: Partial<AccessClaims>;
  try {
    c = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (
    typeof c.sub !== 'string' ||
    typeof c.sid !== 'string' ||
    !Number.isInteger(c.iat) ||
    !Number.isInteger(c.exp)
  ) {
    return null;
  }
  if (c.exp! <= nowSeconds || c.iat! > nowSeconds + 60) return null;
  return c as AccessClaims;
}
