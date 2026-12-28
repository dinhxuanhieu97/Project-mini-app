import { RequiresFeature } from '../auth/auth.guard';
import { Body, Controller, Get, HttpCode, Ip, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { assertUuid } from '../common/errors';
import { BookingsService } from './bookings.service';

const optional = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/** Lịch hẹn của shop. Mọi vai trò xử lý được lịch; cài đặt đặt lịch chỉ OWNER/ADMIN đổi. */
@Controller('v1/manage/bookings')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  list(@Auth() a: AuthContext, @Query() query: Record<string, unknown>) {
    return this.bookings.list(a.merchantId!, optional(query.filter), query);
  }

  @Post()
  @RequiresFeature('bookings')
  @HttpCode(201)
  add(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.bookings.add(a.merchantId!, body);
  }

  @Get('summary')
  summary(@Auth() a: AuthContext) {
    return this.bookings.summary(a.merchantId!);
  }

  @Get('settings')
  settings(@Auth() a: AuthContext) {
    return this.bookings.settings(a.merchantId!);
  }

  @Put('settings')
  @RequiresFeature('bookings')
  @MerchantRoles('OWNER', 'ADMIN')
  save(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.bookings.save(a.merchantId!, body);
  }

  @Put(':id/time')
  reschedule(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.bookings.reschedule(a.merchantId!, assertUuid(id, 'id'), body);
  }

  @Put(':id/status')
  setStatus(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.bookings.setStatus(a.merchantId!, assertUuid(id, 'id'), body);
  }
}

@Controller('v1/public')
export class PublicBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get('booking-options')
  options(@Query('merchantId') merchantId: unknown) {
    return this.bookings.options(assertUuid(merchantId, 'merchantId'));
  }

  @Get('booking-slots')
  slots(@Query('merchantId') merchantId: unknown, @Query('serviceId') serviceId: unknown, @Query('date') date: unknown, @Query('staffId') staffId: unknown) {
    const staff = optional(staffId);
    return this.bookings.slots(assertUuid(merchantId, 'merchantId'), assertUuid(serviceId, 'serviceId'), optional(date) ?? '', staff && assertUuid(staff, 'staffId'));
  }

  @Post('bookings')
  @HttpCode(201)
  place(@Query('merchantId') merchantId: unknown, @Ip() ip: string, @Body() body: unknown) {
    return this.bookings.place(assertUuid(merchantId, 'merchantId'), ip, body);
  }

  @Get('bookings/:clientRef')
  receipt(@Query('merchantId') merchantId: unknown, @Param('clientRef') clientRef: string) {
    return this.bookings.receiptByRef(assertUuid(merchantId, 'merchantId'), assertUuid(clientRef, 'clientRef'));
  }
}
