import { HttpException, HttpStatus } from '@nestjs/common';
import type { ConfigIssue } from '@saas/schema';

/** Lỗi chuẩn: { code, message, issues? }. */
export class ApiError extends HttpException {
  constructor(status: HttpStatus, code: string, message: string, issues?: ConfigIssue[]) {
    super(issues ? { code, message, issues } : { code, message }, status);
  }
}

export const notFound = (what = 'Không tìm thấy') => new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', what);
export const badRequest = (message: string, issues?: ConfigIssue[]) =>
  new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_INPUT', message, issues);

export const emailNotVerified = (action: string) =>
  new ApiError(HttpStatus.FORBIDDEN, 'EMAIL_NOT_VERIFIED', `Xác minh email trước khi ${action}. Mở thư xác minh hoặc bấm "Gửi lại thư xác minh" ở đầu trang.`);

/** Tài khoản tạo bằng Google, Facebook chưa đặt mật khẩu. */
export const passwordNotSet = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'PASSWORD_NOT_SET', 'Tài khoản của bạn chưa có mật khẩu. Vào Cài đặt, mục Cách đăng nhập, bấm "Đặt mật khẩu" rồi làm lại bước này.');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID_RE.test(value);

export function assertUuid(value: unknown, name: string): string {
  if (!isUuid(value)) throw badRequest(`${name} không hợp lệ`);
  return value;
}
