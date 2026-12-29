import { Inject, Injectable } from '@nestjs/common';
import { mailTime } from '../common/mail-text';
import { DbService } from '../db/db.service';
import { ALERT_OPTIONS } from '../tokens';
import type { AlertOptions } from './alerts.service';

@Injectable()
export class MiniappRemindersService {
  constructor(
    private readonly db: DbService,
    @Inject(ALERT_OPTIONS) private readonly opts: AlertOptions,
  ) {}

  async run(): Promise<number> {
    const { platformSmtp, adminUrl, mailer } = this.opts;
    if (!platformSmtp || !adminUrl) return 0;
    const now = this.opts.now ?? (() => new Date());
    let sent = 0;
    for (let i = 0; i < 10; i++) {
      const claim = (await this.db.pool.query('SELECT * FROM platform_claim_miniapp_mail($1)', [now()])).rows[0];
      if (!claim) break;
      const { shop_id: id, release_version: version, emails } = claim;
      // Đọc đúng bản đã nhận, không đánh dấu nhầm bản xuất bản trong lúc gửi.
      const shop = await this.db.withMerchant(id, async (c) =>
        (await c.query(
          `SELECT m.name,r.created_at FROM merchants m JOIN apps a ON a.merchant_id=m.id AND a.kind='miniapp'
           JOIN app_releases r ON r.app_id=a.id WHERE m.id=$1 AND m.status<>'deleted' AND r.version=$2`,
          [id, version],
        )).rows[0],
      );
      let ok = false;
      if (shop) {
        const link = adminUrl.replace(/\/+$/, '') + '/miniapps/' + id;
        const name = shop.name.replace(/[\r\n]+/g, ' ');
        try {
          await mailer.send(platformSmtp, {
            to: emails,
            subject: '[Mini App] Cửa hàng vừa xuất bản',
            text: `Cửa hàng ${name} đã xuất bản Mini App lúc ${mailTime(shop.created_at, 'vi')} (giờ Việt Nam).\n\nXem và hỗ trợ\n${link}`,
          });
          ok = true;
          sent++;
        } catch {
          // Không lưu phản hồi SMTP có thể chứa thông tin đăng nhập. DB hẹn thử lại.
        }
      }
      await this.db.pool.query('SELECT platform_finish_miniapp_mail($1,$2,$3,$4,$5)', [id, claim.claim, version, now(), ok]);
    }
    return sent;
  }
}
