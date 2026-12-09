import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors';
import { DbService } from '../db/db.service';

/** Dùng sau AuthGuard: chỉ quản trị viên nền tảng (bảng `platform_admins`). */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(private readonly db: DbService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const userId: string | undefined = ctx.switchToHttp().getRequest().auth?.userId;
    const ok = !!userId && (await this.db.withContext({ userId }, async (c) => (await c.query('SELECT is_platform_admin() AS ok')).rows[0].ok));
    if (!ok) throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_PLATFORM_ADMIN', 'Chỉ quản trị viên nền tảng làm được việc này');
    return true;
  }
}
