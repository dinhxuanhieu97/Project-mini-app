// Chép từ PNTicket (auth/totp.ts, lớp SecretBox).
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/** Mã hóa bí mật trước khi lưu DB (AES-256-GCM, khóa dẫn xuất từ bí mật máy chủ bằng HKDF). */
export class SecretBox {
  private readonly key: Buffer;

  /** `info` tách khóa theo mục đích: cùng SECRET_KEY nhưng bí mật SMTP, bí mật 2FA, khóa cổng thanh toán, khóa Zalo Checkout dùng các khóa khác nhau. */
  constructor(masterSecret: string, info: 'smtp-secret-v1' | 'totp-secret-v1' | 'gateway-secret-v1' | 'zalo-checkout-v1' | 'sepay-api-v1' | 'sepay-webhook-v1' = 'smtp-secret-v1') {
    this.key = Buffer.from(hkdfSync('sha256', masterSecret, 'saas-miniapp', info, 32));
  }

  seal(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), enc.toString('base64')].join('.');
  }

  open(sealed: string): string {
    const [v, iv, tag, enc] = sealed.split('.');
    if (v !== 'v1' || !iv || !tag || !enc) throw new Error('Bí mật lưu sai định dạng');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'), { authTagLength: 16 });
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(enc, 'base64')), decipher.final()]).toString('utf8');
  }
}
