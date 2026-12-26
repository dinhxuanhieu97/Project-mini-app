import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AppConfig, RawBlock } from '@saas/schema';
import { isUuid } from '../common/errors';
import { SHOWN } from '../content/content.service';
import { MediaService } from '../content/media.service';
import { DbService } from '../db/db.service';
import { DEFAULT_SHARE_CARD, type ShareCard, renderShareCard } from './share-card';

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined);

/** Chỉ đọc bản ĐÃ PHÁT HÀNH của cửa hàng đang hoạt động; mọi trường hợp khác trả cùng một thẻ mặc định. */
@Injectable()
export class ShareCardService {
  constructor(
    private readonly db: DbService,
    private readonly media: MediaService,
  ) {}

  async html(merchantId: unknown): Promise<string> {
    return renderShareCard(isUuid(merchantId) ? await this.card(merchantId.toLowerCase()) : DEFAULT_SHARE_CARD);
  }

  private card(merchantId: string): Promise<ShareCard> {
    return this.db.withMerchant(merchantId, async (c) => {
      const row = (
        await c.query<{ name: string; config: AppConfig }>(
          `SELECT m.name, r.config
           FROM merchants m
           JOIN apps a ON a.merchant_id = m.id AND a.kind = 'miniapp'
           JOIN app_releases r ON r.id = a.published_release_id
           WHERE m.id = $1 AND m.status = 'active'`,
          [merchantId],
        )
      ).rows[0];
      if (!row) return DEFAULT_SHARE_CARD;

      const blocks: RawBlock[] = row.config.pages.home.blocks.filter((b) => !b.hidden);
      const header = blocks.find((b) => b.type === 'header')?.props;
      const banner = blocks.some((b) => b.type === 'banner') ? await this.banner(c, merchantId) : undefined;
      const logo = banner ? undefined : (text(header?.logoUrl) ?? row.config.theme.logoUrl ?? (await this.profileLogo(c, merchantId)));
      return {
        title: text(header?.title) ?? row.name,
        description: text(header?.subtitle) ?? DEFAULT_SHARE_CARD.description,
        ...(banner ? { image: { url: banner, large: true } } : logo ? { image: { url: logo, large: false } } : {}),
      };
    });
  }

  /** Banner đầu tiên khách đang thấy. Banner là nội dung sống, không đóng theo bản phát hành. */
  private async banner(c: PoolClient, merchantId: string): Promise<string | undefined> {
    const row = (
      await c.query<{ image_id: string }>(
        `SELECT image_id FROM content_items i
         WHERE kind = 'banner' AND image_id IS NOT NULL AND ${SHOWN} ORDER BY sort_order, created_at, id LIMIT 1`,
      )
    ).rows[0];
    return row && this.media.url(merchantId, row.image_id);
  }

  private async profileLogo(c: PoolClient, merchantId: string): Promise<string | undefined> {
    const id = (await c.query<{ logo: string | null }>(`SELECT data->>'logoId' AS logo FROM shop_profiles`)).rows[0]?.logo;
    return id ? this.media.url(merchantId, id) : undefined;
  }
}
