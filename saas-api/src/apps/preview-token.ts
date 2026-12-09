import { createHmac, timingSafeEqual } from 'node:crypto';

/** Mã xem thử bản nháp sống ngắn: quét QR trong lúc thiết kế, không phải khóa dùng lâu. */
export const PREVIEW_TTL_SECONDS = 30 * 60;

interface Claims {
  m: string;
  a: string;
  e: number;
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const sign = (secret: string, body: string) => createHmac('sha256', `preview-token:${secret}`).update(body).digest();

/** Token không trạng thái: gắn với đúng một shop và một app, hết hạn tự vô hiệu. Không dùng được như phiên đăng nhập. */
export function signPreviewToken(secret: string, merchantId: string, appId: string, now: Date): { token: string; expiresAt: Date } {
  const e = Math.floor(now.getTime() / 1000) + PREVIEW_TTL_SECONDS;
  const body = b64(JSON.stringify({ m: merchantId, a: appId, e } satisfies Claims));
  return { token: `${body}.${b64(sign(secret, body))}`, expiresAt: new Date(e * 1000) };
}

/** Trả appId nếu token đúng chữ ký, đúng shop và chưa hết hạn; ngược lại null. */
export function verifyPreviewToken(secret: string, token: unknown, merchantId: string, now: Date): string | null {
  if (typeof token !== 'string' || token.length > 400) return null;
  const [body, mac, extra] = token.split('.');
  if (!body || !mac || extra !== undefined) return null;
  const expected = sign(secret, body);
  const given = Buffer.from(mac, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const c = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<Claims>;
    if (c.m !== merchantId || typeof c.a !== 'string' || typeof c.e !== 'number') return null;
    return c.e * 1000 > now.getTime() ? c.a : null;
  } catch {
    return null;
  }
}
