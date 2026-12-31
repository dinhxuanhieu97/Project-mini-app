import { Body, Controller, Delete, Get, Ip, Param, Post, Put, UseGuards } from '@nestjs/common';
import { Auth, AuthContext, AuthGuard, MerchantRoles, RequiresFeature } from '../auth/auth.guard';
import { assertUuid } from '../common/errors';
import { MembersService } from './members.service';

/**
 * Thành viên của shop (S14, T5). OWNER, ADMIN xem và mời; chỉ OWNER đổi vai trò.
 * Gỡ: mọi vai trò gọi được (tự rời), quyền chi tiết kiểm trong `MembersService.remove`.
 */
@Controller('v1/manage/members')
@UseGuards(AuthGuard)
@MerchantRoles('OWNER', 'ADMIN')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  list(@Auth() a: AuthContext) {
    return this.members.list(a.merchantId!);
  }

  @Get('events')
  events(@Auth() a: AuthContext) {
    return this.members.events(a.merchantId!);
  }

  @Post('invites')
  @RequiresFeature('members')
  invite(@Auth() a: AuthContext, @Body() body: unknown, @Ip() ip: string) {
    return this.members.invite(a, body, ip);
  }

  @Delete('invites/:id')
  revokeInvite(@Auth() a: AuthContext, @Param('id') id: string, @Ip() ip: string) {
    return this.members.revokeInvite(a, assertUuid(id, 'id'), ip);
  }

  @Put(':userId')
  @MerchantRoles('OWNER')
  changeRole(@Auth() a: AuthContext, @Param('userId') userId: string, @Body() body: unknown, @Ip() ip: string) {
    return this.members.changeRole(a, assertUuid(userId, 'userId'), body, ip);
  }

  @Delete(':userId')
  @MerchantRoles('OWNER', 'ADMIN', 'STAFF')
  remove(@Auth() a: AuthContext, @Param('userId') userId: string, @Ip() ip: string) {
    return this.members.remove(a, assertUuid(userId, 'userId'), ip);
  }
}
