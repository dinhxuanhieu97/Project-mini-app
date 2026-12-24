import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { GATEWAY_OPTIONS } from '../tokens';
import { GatewaysService, type GatewayOptions } from './gateways.service';

/** Tác vụ nền hỏi lại các khoản trả qua cổng; bỏ lượt nếu lượt trước chưa xong (mẫu AlertDispatcher). */
@Injectable()
export class PaymentChecker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(PaymentChecker.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<unknown> | undefined;

  constructor(
    private readonly gateways: GatewaysService,
    @Inject(GATEWAY_OPTIONS) private readonly opts: GatewayOptions,
  ) {}

  onApplicationBootstrap(): void {
    if (!(this.opts.zalopay || this.opts.momo) || this.opts.intervalMs < 1000) return;
    this.timer = setInterval(() => this.tick(), this.opts.intervalMs);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.running;
  }

  private tick(): void {
    this.running ??= this.gateways
      .checkDue()
      .catch((e) => this.log.error('Tác vụ hỏi lại khoản đang chờ lỗi', e instanceof Error ? e.stack : String(e)))
      .finally(() => (this.running = undefined));
  }
}
