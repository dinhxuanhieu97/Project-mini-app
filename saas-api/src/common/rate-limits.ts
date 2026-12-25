import { HttpStatus } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from './errors';
import { IpLimiter } from './ip-limiter';

/**
 * Giới hạn số lần theo IP cho các đường vào không cần đăng nhập (T1: S11, S68).
 * IP lấy từ `req.ip`, nên phải đặt `trust proxy` đúng (xem `parseTrustProxy`).
 */
export interface RateLimits {
  /** Mọi request `v1/public/*` (trừ webhook) của một IP trong 1 phút. Khách Mini App sau NAT nhà mạng dùng chung IP (CGNAT) nên để rộng (S88). */
  publicPerMinute: number;
  /** Ảnh của Kho mẫu trong 1 phút, đếm riêng: một trang có hàng chục ảnh, đếm chung thì vài người cùng mạng xem Kho mẫu là chặn luôn Mini App (S412). */
  templateImagesPerMinute: number;
  /** Số lần gọi đăng nhập của một IP trong 15 phút. */
  loginPerIp: number;
  /** Số lần đăng nhập sai của một cặp IP + email trong 15 phút; vượt thì cặp đó phải chờ, nơi khác vẫn vào được. */
  loginFailsPerIpEmail: number;
  /** Số tài khoản một IP được đăng ký trong 1 giờ. */
  registerPerIp: number;
  /** Số thư tài khoản (quên mật khẩu, gửi lại thư xác minh) một IP được yêu cầu trong 1 giờ. */
  mailPerIp: number;
  /** Số thư tài khoản gửi tới một email trong 1 giờ. */
  mailPerEmail: number;
  /** Số lần thử mã đặt lại mật khẩu / xác minh email của một IP trong 1 giờ. */
  tokenPerIp: number;
  /** Số thư thử một cửa hàng được gửi trong 1 giờ. */
  testMailPerShop: number;
  now?: () => Date;
}

export const DEFAULT_RATE_LIMITS: RateLimits = {
  // S88: Nâng lên 1200 (từ 600) vì CGNAT nhiều người dùng chung một IP 4G.
  publicPerMinute: 1200,
  templateImagesPerMinute: 6000,
  loginPerIp: 30,
  loginFailsPerIpEmail: 5,
  registerPerIp: 5,
  mailPerIp: 10,
  mailPerEmail: 3,
  tokenPerIp: 30,
  testMailPerShop: 5,
};

export const tooManyRequests = (message = 'Bạn thao tác quá nhiều lần trong thời gian ngắn. Vui lòng thử lại sau.') =>
  new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_REQUESTS', message);

export function limiter(max: number, windowSeconds: number, limits: RateLimits, reject: () => Error = () => tooManyRequests()) {
  return new IpLimiter(max, windowSeconds, reject, limits.now ? () => limits.now!().getTime() : Date.now);
}

const TEMPLATE_IMAGE = /^\/v1\/public\/templates\/[^/]+\/images\//;

/** Middleware Express cho `v1/public/*`. Webhook ngân hàng không tính (đến từ máy chủ đối tác, đã có khóa riêng). */
export function publicRateLimit(limits: RateLimits) {
  const general = limiter(limits.publicPerMinute, 60, limits);
  const templateImages = limiter(limits.templateImagesPerMinute, 60, limits);
  return (req: Request, res: Response, next: NextFunction) => {
    // Express khớp đường dẫn không phân biệt hoa thường: so cùng cách, không thì `/v1/PUBLIC/...` lọt qua giới hạn.
    const path = req.path.toLowerCase();
    if (!path.startsWith('/v1/public/') || path.startsWith('/v1/public/webhooks/')) return next();
    try {
      (TEMPLATE_IMAGE.test(path) ? templateImages : general).hit(req.ip ?? 'unknown');
      next();
    } catch (e) {
      res.status(429).set('Retry-After', '60').json((e as ApiError).getResponse());
    }
  };
}

/**
 * Giá trị `trust proxy` của Express từ biến `TRUST_PROXY`. Mặc định chỉ tin proxy chạy cùng máy hoặc trong mạng nội bộ
 * (reverse proxy, máy chủ Portal): IP khách lấy từ X-Forwarded-For mà các proxy đó ghi. Kết nối thẳng từ Internet
 * thì bỏ qua X-Forwarded-For, nên khách không tự khai IP được. `false` = không tin proxy nào; số = số tầng proxy.
 */
export function parseTrustProxy(v: string | undefined): boolean | number | string {
  const s = (v ?? '').trim();
  if (!s) return 'loopback, uniquelocal';
  if (s === 'false') return false;
  if (/^\d+$/.test(s)) return Number(s);
  return s;
}
