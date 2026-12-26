import { CanActivate, ExecutionContext, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PLATFORM_PERMISSIONS, type PlatformPermission, type PlatformRole } from '@saas/schema';
import type { AuthContext } from '../auth/auth.guard';
import { ApiError } from '../common/errors';
import { DbService } from '../db/db.service';

type Requirement = PlatformPermission | 'session' | 'public';
export const PlatformCan = (permission: Requirement) => SetMetadata('platformCan', permission);
export type PlatformContext = AuthContext & { ip: string; platformRole: PlatformRole };

export const forbidden = () => new ApiError(HttpStatus.FORBIDDEN, 'PLATFORM_FORBIDDEN', 'Vai trò của bạn không có quyền thực hiện thao tác này');

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(private readonly db: DbService, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const a: PlatformContext = req.auth;
    const rule = this.reflector.get<Requirement>('platformCan', ctx.getHandler());
    if (!rule || rule === 'public' || !a) throw forbidden();
    a.ip = req.ip;
    const permission = rule === 'session' ? 'overview.read' : rule;
    const row = await this.db.withPlatform(a.userId, a.ip, async (c) =>
      (await c.query('SELECT role, platform_can($2) AS allowed FROM platform_admins WHERE user_id=$1', [a.userId, permission])).rows[0]);
    if (!row) throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_PLATFORM_ADMIN', 'Chỉ quản trị viên nền tảng làm được việc này');
    a.platformRole = row.role;
    const permissions: readonly PlatformPermission[] = PLATFORM_PERMISSIONS[a.platformRole];
    if (!row.allowed || !permissions?.includes(permission)) throw forbidden();
    return true;
  }
}
