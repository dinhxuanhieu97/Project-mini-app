import { HttpStatus, Injectable } from '@nestjs/common';
import { SwitchTemplateInput, validateAppConfig, type AppConfig } from '@saas/schema';
import type { PoolClient } from 'pg';
import { forgetUndo, readDraft, type DraftView } from '../apps/apps.service';
import { ApiError, badRequest } from '../common/errors';
import { DbService } from '../db/db.service';
import { EntitlementsService, type LimitKey } from '../entitlements/entitlements.service';
import { applyTemplate, type ContentCounts } from './apply-template';
import { TemplatesService } from './templates.service';

/** Đổi mẫu cho cửa hàng đang có (S169). Chỉ ghi bản nháp giao diện; nội dung, đơn, lịch và bản khách đang thấy không đổi. */
@Injectable()
export class DraftTemplateService {
  constructor(
    private readonly db: DbService,
    private readonly templates: TemplatesService,
    private readonly entitlements: EntitlementsService,
  ) {}

  /** Giao diện của shop nếu dùng mẫu này. Không ghi gì. */
  preview(merchantId: string, appId: string, slug: string): Promise<{ config: AppConfig }> {
    this.templates.get(slug);
    return this.db.withMerchant(merchantId, async (c) => ({ config: await this.merge(c, (await readDraft(c, appId)).config, slug) }));
  }

  switch(merchantId: string, appId: string, body: unknown): Promise<DraftView> {
    const r = SwitchTemplateInput.safeParse(body);
    if (!r.success) throw badRequest('Dữ liệu không hợp lệ', r.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })));
    const { revision, templateSlug, importSample } = r.data;
    this.templates.get(templateSlug);
    const written: string[] = [];
    return this.db.withMerchant(merchantId, async (c) => {
      const draft = await this.lock(c, appId, revision);
      // Hàng mẫu thêm ở trạng thái ẩn, nên không đổi hàng khách đang thấy và không làm lệch phần ghép giao diện bên dưới.
      if (importSample) {
        for (const [kind, n] of Object.entries(this.templates.contentCounts(templateSlug))) await this.entitlements.assertRoom(c, `items.${kind}` as LimitKey, n);
        written.push(...(await this.templates.copyInto(c, merchantId, templateSlug, { hidden: true, checkRoom: true })));
      }
      // Đổi nhiều mẫu liên tiếp vẫn quay về giao diện trước lần đổi đầu.
      await c.query(
        `UPDATE app_drafts SET
           undo_config = coalesce(undo_config, config),
           undo_template_id = CASE WHEN undo_config IS NULL THEN $3 ELSE undo_template_id END,
           config = $2, revision = revision + 1, updated_at = now()
         WHERE app_id = $1`,
        [appId, await this.merge(c, draft.config, templateSlug), draft.templateId],
      );
      await c.query('UPDATE apps SET template_id = $2 WHERE id = $1', [appId, templateSlug]);
      return readDraft(c, appId);
    }).catch(async (e) => {
      await this.templates.discardImages(merchantId, written).catch(() => undefined);
      throw e;
    });
  }

  restore(merchantId: string, appId: string, body: unknown): Promise<DraftView> {
    const revision = (body as { revision?: unknown } | null | undefined)?.revision;
    if (!Number.isInteger(revision)) throw badRequest('Thiếu revision');
    return this.db.withMerchant(merchantId, async (c) => {
      const draft = await this.lock(c, appId, revision as number);
      if (!draft.restorable) throw new ApiError(HttpStatus.CONFLICT, 'NOTHING_TO_RESTORE', 'Không còn giao diện cũ để quay lại');
      await c.query('UPDATE apps SET template_id = (SELECT undo_template_id FROM app_drafts WHERE app_id = $1) WHERE id = $1', [appId]);
      await c.query('UPDATE app_drafts SET config = undo_config, revision = revision + 1, updated_at = now() WHERE app_id = $1', [appId]);
      await forgetUndo(c, appId);
      return readDraft(c, appId);
    });
  }

  /** Khóa bản nháp rồi mới so revision: hai người bấm cùng lúc thì người sau nhận 409, không ghi đè nhau. */
  private async lock(c: PoolClient, appId: string, revision: number): Promise<DraftView> {
    await c.query('SELECT 1 FROM app_drafts WHERE app_id = $1 FOR UPDATE', [appId]);
    const draft = await readDraft(c, appId);
    if (draft.revision !== revision) throw new ApiError(HttpStatus.CONFLICT, 'REVISION_CONFLICT', 'Bản nháp đã được sửa ở nơi khác, hãy tải lại');
    return draft;
  }

  private async merge(c: PoolClient, config: AppConfig, slug: string): Promise<AppConfig> {
    const current = validateAppConfig(config);
    if (!current.ok) throw badRequest('Giao diện đang sửa còn lỗi, hãy sửa trước khi đổi mẫu', current.issues);
    const rows = (await c.query('SELECT kind, count(*)::int AS total, (count(*) FILTER (WHERE visible))::int AS visible FROM content_items WHERE trashed_at IS NULL GROUP BY kind')).rows;
    const of = (kind: string) => {
      const row = rows.find((r) => r.kind === kind);
      return { total: row?.total ?? 0, visible: row?.visible ?? 0 };
    };
    const counts: ContentCounts = { product: of('product'), service: of('service'), category: of('category'), banner: of('banner'), promotion: of('promotion'), post: of('post') };
    const { name } = (await c.query('SELECT name FROM merchants')).rows[0];
    const merged = validateAppConfig(applyTemplate(current.config, this.templates.view(slug).config, counts, name));
    if (!merged.ok) throw new Error(`Ghép mẫu ${slug} ra cấu hình sai: ${JSON.stringify(merged.issues)}`);
    return merged.config;
  }
}
