import { CanActivate, ExecutionContext, HttpStatus, Inject, Injectable, SetMetadata, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiError, assertUuid } from '../common/errors';
import { AUTH_OPTIONS } from '../tokens';
import { AuthOptions, AuthService, Role } from './auth.service';
import { verifyJwt } from './jwt';

export interface AuthContext {
  userId: string;
  sessionId: string;
  /** Có khi route yêu cầu ngữ cảnh shop (header x-merchant-id). */
  merchantId?: string;
  role?: Role;
}

const MERCHANT_ROLES = 'merchantRoles';
export const ALL_ROLES: Role[] = ['OWNER', 'ADMIN', 'STAFF'];

/** Route cần ngữ cảnh shop (header `x-merchant-id`) và một trong các vai trò. */
export const MerchantRoles = (...roles: Role[]) => SetMetadata(MERCHANT_ROLES, roles);

const BUILDER_WRITE = 'builderWrite';
/** Thao tác sửa Builder, nội dung, ảnh: bị khóa mềm khi gói hết hạn (đơn hàng, lịch hẹn, gia hạn vẫn dùng được). */
export const BuilderWrite = () => SetMetadata(BUILDER_WRITE, true);

const VERIFIED_EMAIL = 'verifiedEmail';
/** Thao tác cần người làm đã xác minh email (S87): phát hành, quay lại bản cũ. */
export const VerifiedEmail = () => SetMetadata(VERIFIED_EMAIL, true);

export const emailNotVerified = (action: string) =>
  new ApiError(HttpStatus.FORBIDDEN, 'EMAIL_NOT_VERIFIED', `Xác minh email trước khi ${action}. Mở thư xác minh hoặc bấm "Gửi lại thư xác minh" ở đầu trang.`);

const unauthenticated = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vui lòng đăng nhập');

/**
 * 1) Bearer access token hợp lệ + phiên còn hiệu lực (đăng xuất/xoay vòng có tác dụng ngay).
 * 2) Nếu route có @MerchantRoles: kiểm tra thành viên shop dưới RLS, shop đang hoạt động, đúng vai trò.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
    @Inject(AUTH_OPTIONS) private readonly opts: AuthOptions,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const header: unknown = req.headers.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) throw unauthenticated();
    const nowSec = Math.floor((this.opts.now?.() ?? new Date()).getTime() / 1000);
    const claims = verifyJwt(header.slice(7), this.opts.jwtSecret, nowSec);
    if (!claims || !(await this.auth.sessionActive(claims.sub, claims.sid))) throw unauthenticated();
    const auth: AuthContext = { userId: claims.sub, sessionId: claims.sid };

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(MERCHANT_ROLES, [ctx.getHandler(), ctx.getClass()]);
    if (roles) {
      const raw = req.headers['x-merchant-id'];
      if (!raw) throw new ApiError(HttpStatus.BAD_REQUEST, 'MERCHANT_REQUIRED', 'Thiếu cửa hàng đang thao tác (x-merchant-id)');
      const merchantId = assertUuid(raw, 'x-merchant-id');
      const m = await this.auth.membership(auth.userId, merchantId);
      if (!m) throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_A_MEMBER', 'Bạn không có quyền với cửa hàng này');
      if (m.status === 'deleted') throw new ApiError(HttpStatus.FORBIDDEN, 'SHOP_DELETED', 'Cửa hàng này đã bị xóa. Chủ cửa hàng khôi phục được ở trang Cài đặt.');
      if (m.status !== 'active') throw new ApiError(HttpStatus.FORBIDDEN, 'MERCHANT_SUSPENDED', 'Cửa hàng đang bị tạm ngưng');
      if (!roles.includes(m.role)) throw new ApiError(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Vai trò của bạn không được thực hiện thao tác này');
      if (this.reflector.getAllAndOverride<boolean | undefined>(BUILDER_WRITE, [ctx.getHandler(), ctx.getClass()]) && m.plan_expires_at && m.plan_expires_at <= (this.opts.now?.() ?? new Date())) {
        throw new ApiError(HttpStatus.PAYMENT_REQUIRED, 'PLAN_EXPIRED', 'Gói của cửa hàng đã hết hạn. Gia hạn để tiếp tục chỉnh sửa; ứng dụng của khách vẫn hoạt động.');
      }
      auth.merchantId = merchantId;
      auth.role = m.role;
    }
    if (this.reflector.getAllAndOverride<boolean | undefined>(VERIFIED_EMAIL, [ctx.getHandler(), ctx.getClass()]) && !(await this.auth.emailVerified(auth.userId))) {
      throw emailNotVerified('phát hành Mini App');
    }
    req.auth = auth;
    return true;
  }
}

export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthContext => ctx.switchToHttp().getRequest().auth);
