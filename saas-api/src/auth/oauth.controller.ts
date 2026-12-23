import { Body, Controller, Get, Headers, HttpCode, Ip, Post, UseGuards } from '@nestjs/common';
import { localeOfRequest } from '../common/mail-text';
import { Auth, AuthContext, AuthGuard } from './auth.guard';
import { OAuthService } from './oauth.service';

/** Đăng nhập bằng Google, Facebook (BR-074). Chỉ máy chủ Portal gọi; `flow` nằm trong cookie HttpOnly của trình duyệt. */
@Controller('v1/auth')
export class OAuthController {
  constructor(private readonly oauth: OAuthService) {}

  @Get('oauth/providers')
  providers() {
    return this.oauth.providers();
  }

  @Post('oauth/start')
  @HttpCode(200)
  start(@Body() body: unknown, @Ip() ip: string) {
    return this.oauth.start(body, ip);
  }

  @Post('oauth/callback')
  @HttpCode(200)
  callback(@Body() body: unknown, @Ip() ip: string, @Headers('user-agent') ua?: string) {
    return this.oauth.callback(body, ua, ip);
  }

  @Post('oauth/pending')
  @HttpCode(200)
  pending(@Body() body: unknown) {
    return this.oauth.pending(body);
  }

  @Post('oauth/otp')
  @HttpCode(200)
  otp(@Body() body: unknown, @Ip() ip: string, @Headers('user-agent') ua?: string) {
    return this.oauth.otp(body, ua, ip);
  }

  @Post('oauth/confirm')
  @HttpCode(200)
  confirm(@Body() body: unknown, @Ip() ip: string, @Headers('user-agent') ua?: string) {
    return this.oauth.confirm(body, ua, ip);
  }

  @Post('oauth/signup')
  @HttpCode(201)
  signup(@Body() body: unknown, @Ip() ip: string, @Headers('user-agent') ua?: string, @Headers('x-locale') locale?: string) {
    return this.oauth.signup(body, ua, ip, localeOfRequest(locale));
  }

  @Post('oauth/link')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  link(@Auth() a: AuthContext, @Body() body: unknown, @Ip() ip: string) {
    return this.oauth.startLink(a, body, ip);
  }

  @Get('identities')
  @UseGuards(AuthGuard)
  identities(@Auth() a: AuthContext) {
    return this.oauth.list(a.userId);
  }

  @Post('identities/remove')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  remove(@Auth() a: AuthContext, @Body() body: unknown, @Ip() ip: string) {
    return this.oauth.unlink(a, body, ip);
  }
}
