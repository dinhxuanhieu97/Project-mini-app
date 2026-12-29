// Chép từ PNTicket (alerts/staff-alert-dispatcher.ts).
import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ALERT_OPTIONS } from '../tokens';
import { AlertOptions, AlertsService } from './alerts.service';
import { InvoiceRemindersService } from './invoice-reminders.service';
import { MiniappRemindersService } from './miniapp-reminders.service';
import { PlanRemindersService } from './plan-reminders.service';

/** Tác vụ nền gửi thư báo shop; bỏ lượt nếu lượt trước chưa xong. */
@Injectable()
export class AlertDispatcher implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(AlertDispatcher.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<number> | undefined;

  constructor(
    private readonly alerts: AlertsService,
    private readonly reminders: PlanRemindersService,
    private readonly invoiceReminders: InvoiceRemindersService,
    private readonly miniapps: MiniappRemindersService,
    @Inject(ALERT_OPTIONS) private readonly opts: AlertOptions,
  ) {}

  onApplicationBootstrap(): void {
    if (this.opts.intervalMs < 1000) return;
    this.timer = setInterval(() => void this.tick(), this.opts.intervalMs);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.running?.catch(() => undefined);
  }

  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = (async () => {
      const shop = await this.alerts.dispatchDue().catch((e) => {
        this.log.error('Gửi thư báo shop lỗi', e instanceof Error ? e.stack : String(e));
        return 0;
      });
      // Thư nhắc gia hạn lỗi không chặn thư báo đơn và ngược lại.
      const plan = await this.reminders.run().catch((e) => {
        this.log.error('Gửi thư nhắc gia hạn lỗi', e instanceof Error ? e.stack : String(e));
        return 0;
      });
      const invoices = await this.invoiceReminders.run().catch((e) => {
        this.log.error('Gửi thư nhắc hóa đơn chờ xuất lỗi', e instanceof Error ? e.stack : String(e));
        return 0;
      });
      const miniapps = await this.miniapps.run().catch((e) => {
        this.log.error('Gửi thư báo xuất bản Mini App lỗi', e instanceof Error ? e.stack : String(e));
        return 0;
      });
      return shop + plan + invoices + miniapps;
    })();
    try {
      return await this.running;
    } catch (e) {
      this.log.error('Tác vụ gửi thư lỗi', e instanceof Error ? e.stack : String(e));
      return 0;
    } finally {
      this.running = undefined;
    }
  }
}
