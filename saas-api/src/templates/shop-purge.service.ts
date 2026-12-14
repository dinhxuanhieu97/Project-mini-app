import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { MediaService } from '../content/media.service';
import { DbService } from '../db/db.service';

const HOUR = 3_600_000;
const BATCH = 20;

/** Tác vụ nền: xóa hẳn cửa hàng đã xóa quá 30 ngày (S176). Hạn do hàm trong DB quyết. */
@Injectable()
export class ShopPurgeService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(ShopPurgeService.name);
  private timers: NodeJS.Timeout[] = [];
  private running: Promise<number> | undefined;

  constructor(
    private readonly db: DbService,
    private readonly media: MediaService,
  ) {}

  onApplicationBootstrap(): void {
    const tick = () => void this.run().catch((e) => this.log.error('Xóa hẳn cửa hàng quá hạn lỗi', e instanceof Error ? e.stack : String(e)));
    // Lượt đầu sau 1 phút: máy chủ khởi động lại thường xuyên thì vẫn chạy được.
    this.timers = [setTimeout(tick, 60_000), setInterval(tick, HOUR)];
    this.timers.forEach((t) => t.unref());
  }

  async onModuleDestroy(): Promise<void> {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
    await this.running?.catch(() => undefined);
  }

  /** Một lượt, trả số cửa hàng vừa xóa hẳn. */
  run(): Promise<number> {
    this.running ??= this.sweep().finally(() => (this.running = undefined));
    return this.running;
  }

  private async sweep(): Promise<number> {
    const r = await this.db.pool.query<{ id: string }>('SELECT purge_expired_shops($1) AS id', [BATCH]);
    // Quét cả cửa hàng lần trước dọn ảnh lỗi: trạng thái nằm trong DB nên khởi động lại vẫn thử tiếp.
    const pending = await this.db.pool.query<{ id: string }>('SELECT pending_shop_files($1) AS id', [BATCH]);
    // Cửa hàng vừa xóa hẳn luôn được dọn, kể cả khi các cửa hàng cũ dọn lỗi mãi chiếm hết hạn mức của lượt.
    for (const id of new Set([...r.rows, ...pending.rows].map((x) => x.id))) await this.discardFiles(id);
    return r.rows.length;
  }

  /**
   * Chỉ gọi sau khi giao dịch xóa dữ liệu đã ghi xong. Xóa xong mới đánh dấu;
   * lỗi thì ghi log và để tác vụ nền thử lại ở lượt sau.
   */
  async discardFiles(merchantId: string): Promise<void> {
    try {
      await this.media.discard(merchantId);
      await this.db.pool.query('SELECT mark_shop_files_removed($1)', [merchantId]);
    } catch (e) {
      this.log.error(`Chưa xóa được thư mục ảnh của cửa hàng ${merchantId}, sẽ thử lại`, String(e));
    }
  }
}
