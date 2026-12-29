import { Logger } from '@nestjs/common';
import { AlertDispatcher } from './alert-dispatcher';
import { CapturingMailSender } from './mail-sender';

import type { AlertsService } from './alerts.service';
import type { InvoiceRemindersService } from './invoice-reminders.service';
import type { MiniappRemindersService } from './miniapp-reminders.service';
import type { PlanRemindersService } from './plan-reminders.service';

it('vẫn gửi nhắc gia hạn và hóa đơn khi tác vụ báo shop bị lỗi', async () => {
  const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  try {
    const alerts = { dispatchDue: jest.fn().mockRejectedValue(new Error('Hàng đợi tạm thời lỗi')) };
    const plans = { run: jest.fn().mockResolvedValue(2) };
    const invoices = { run: jest.fn().mockResolvedValue(3) };
    const dispatcher = new AlertDispatcher(
      alerts as unknown as AlertsService,
      plans as unknown as PlanRemindersService,
      invoices as unknown as InvoiceRemindersService,
      { run: jest.fn().mockResolvedValue(1) } as unknown as MiniappRemindersService,
      { intervalMs: 0, portalUrl: null, secretKey: 'test', mailer: new CapturingMailSender() },
    );

    await expect(dispatcher.tick()).resolves.toBe(6);
    expect(plans.run).toHaveBeenCalledTimes(1);
    expect(invoices.run).toHaveBeenCalledTimes(1);
  } finally {
    log.mockRestore();
  }
});
