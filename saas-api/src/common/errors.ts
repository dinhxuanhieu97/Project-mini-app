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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function assertUuid(value: unknown, name: string): string {
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw badRequest(`${name} không hợp lệ`);
  return value;
}
