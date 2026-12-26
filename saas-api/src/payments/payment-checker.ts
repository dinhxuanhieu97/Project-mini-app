import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { GATEWAY_OPTIONS } from '../tokens';
import { GatewaysService, type GatewayOptions } from './gateways.service';
import { ZaloCheckoutService } from './zalo-checkout.service';

/** Tác vụ nền hỏi lại các khoản trả qua cổng và đồng bộ đơn với Zalo Checkout; bỏ lượt nếu lượt trước chưa xong (mẫu AlertDispatcher). */
@Injectable()
export class PaymentChecker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(PaymentChecker.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<unknown> | undefined;

  constructor(
    private readonly gateways: GatewaysService,
    private readonly checkout: ZaloCheckoutService,
    @Inject(GATEWAY_OPTIONS) private readonly opts: GatewayOptions,
  ) {}

  onApplicationBootstrap(): void {
    if (!(this.opts.zalopay || this.opts.momo || this.opts.zaloCheckout) || this.opts.intervalMs < 1000) return;
    this.timer = setInterval(() => this.tick(), this.opts.intervalMs);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.running;
  }

  private tick(): void {
    const failed = (what: string) => (e: unknown) => this.log.error(what, e instanceof Error ? e.stack : String(e));
    this.running ??= Promise.all([
      this.gateways.checkDue().catch(failed('Tác vụ hỏi lại khoản đang chờ lỗi')),
      this.checkout.run().catch(failed('Tác vụ đồng bộ Zalo Checkout lỗi')),
    ]).finally(() => (this.running = undefined));
  }
}
