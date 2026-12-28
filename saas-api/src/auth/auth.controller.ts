import { Body, Controller, Get, Headers, HttpCode, Ip, Post, UseGuards } from '@nestjs/common';
import { localeOfRequest } from '../common/mail-text';
import { MembersService } from '../members/members.service';
import { AccountService } from './account.service';
import { Auth, AuthContext, AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { EnableBody, PasswordCodeBody, TwoFactorService, parse } from './two-factor.service';

/** `@Ip()` là IP khách đã qua `trust proxy` (xem configureApp): sau Portal là IP trình duyệt, không phải IP máy Portal. */
@Controller('v1/auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly account: AccountService,
    private readonly twoFactor: TwoFactorService,
    private readonly members: MembersService,
  ) {}

  @Post('register')
  @HttpCode(201)
  register(@Body() body: unknown, @Ip() ip: string, @Headers('user-agent') ua?: string, @Headers('x-locale') locale?: string) {
    return this.auth.register(body, ua, ip, localeOfRequest(locale));
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown, @Ip() ip: string, @Headers('user-agent') ua?: string) {
    return this.auth.login(body, ua, ip);
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() body: unknown, @Headers('user-agent') ua?: string) {
    return this.auth.refresh(body, ua);
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async logout(@Auth() a: AuthContext) {
    await this.auth.logout(a.sessionId);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@Auth() a: AuthContext) {
    return this.auth.me(a.userId);
  }

  /** Ngôn ngữ của tài khoản: dùng cho thư và khi đăng nhập ở máy khác. */
  @Post('locale')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  setLocale(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.auth.setLocale(a.userId, body);
  }

  /** Quên mật khẩu: luôn 202 dù email có tài khoản hay không. */
  @Post('password/forgot')
  @HttpCode(202)
  forgot(@Body() body: unknown, @Ip() ip: string) {
    return this.account.forgot(body, ip);
  }

  @Post('password/reset')
  @HttpCode(200)
  reset(@Body() body: unknown, @Ip() ip: string) {
    return this.account.reset(body, ip);
  }

  @Post('email/verify')
  @HttpCode(200)
  verify(@Body() body: unknown, @Ip() ip: string, @Headers('authorization') authorization?: string) {
    return this.auth.verifyEmail(body, ip, authorization);
  }

  @Post('email/resend')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  resend(@Auth() a: AuthContext, @Ip() ip: string) {
    return this.account.resend(a.userId, ip);
  }

  /** 2FA bước 1: tạo bí mật, trả mã QR (otpauth://) và chuỗi bí mật để nhập tay. */
  @Post('2fa/setup')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  twoFactorSetup(@Auth() a: AuthContext) {
    return this.twoFactor.setup(a.userId);
  }

  /** 2FA bước 2: đúng mật khẩu và mã thì bật; trả mã dự phòng (chỉ hiện một lần). */
  @Post('2fa/enable')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  async twoFactorEnable(@Auth() a: AuthContext, @Body() body: unknown, @Ip() ip: string) {
    const b = parse(EnableBody, body);
    await this.auth.confirmPassword(a.userId, b.password);
    return this.twoFactor.enable(a.userId, a.sessionId, b.code, ip);
  }

  @Post('2fa/disable')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  twoFactorDisable(@Auth() a: AuthContext, @Body() body: unknown, @Ip() ip: string) {
    const b = parse(PasswordCodeBody, body);
    return this.auth.withPasswordAndOtp(a.userId, b.password, ip, () => this.twoFactor.disable(a.userId, b.code, ip));
  }

  @Post('2fa/recovery-codes')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  twoFactorRecoveryCodes(@Auth() a: AuthContext, @Body() body: unknown, @Ip() ip: string) {
    const b = parse(PasswordCodeBody, body);
    return this.auth.withPasswordAndOtp(a.userId, b.password, ip, () => this.twoFactor.regenerate(a.userId, b.code, ip));
  }

  /** Xem lời mời trước khi đăng nhập: tên shop, email được mời, vai trò. */
  @Post('invites/preview')
  @HttpCode(200)
  invitePreview(@Body() body: unknown, @Ip() ip: string) {
    return this.members.preview(body, ip);
  }

  @Post('invites/accept')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  inviteAccept(@Auth() a: AuthContext, @Body() body: unknown, @Ip() ip: string) {
    return this.members.accept(a.userId, body, ip);
  }
}
