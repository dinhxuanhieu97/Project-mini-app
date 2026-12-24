import { HttpStatus, Injectable } from '@nestjs/common';
import { SwitchTemplateInput, validateAppConfig, type AppConfig } from '@saas/schema';
import type { PoolClient } from 'pg';
import { forgetUndo, readDraft, type DraftView } from '../apps/apps.service';
import { ApiError, badRequest } from '../common/errors';
import { MediaService } from '../content/media.service';
import { discardStaged, stageRemoval } from '../content/staged';
import { DbService } from '../db/db.service';
import { EntitlementsService, type LimitKey } from '../entitlements/entitlements.service';
import { applyTemplate, relinkPosts, type ContentCounts } from './apply-template';
import { templateConfig, type PostIds } from './catalog';
import { TemplatesService } from './templates.service';

const KINDS = ['product', 'service', 'category', 'banner', 'promotion', 'post'] as const;

/**
 * Đổi mẫu cho cửa hàng đang có (S169). Chỉ ghi bản nháp: giao diện, và nội dung ở trạng thái chờ xuất bản.
 * Đơn, lịch và mọi thứ khách đang thấy không đổi cho tới khi xuất bản.
 */
@Injectable()
export class DraftTemplateService {
  constructor(
    private readonly db: DbService,
    private readonly templates: TemplatesService,
    private readonly entitlements: EntitlementsService,
    private readonly media: MediaService,
  ) {}

  async switch(merchantId: string, appId: string, body: unknown): Promise<DraftView> {
    const r = SwitchTemplateInput.safeParse(body);
    if (!r.success) throw badRequest('Dữ liệu không hợp lệ', r.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })));
    const { revision, templateSlug, clearOld = false, importSample = false } = r.data;
    this.templates.get(templateSlug);
    const written: string[] = [];
    let unused: string[] = [];
    let result: DraftView;
    try {
      result = await this.db.withMerchant(merchantId, async (c) => {
        const draft = await this.lock(c, merchantId, appId, revision);
        // Lựa chọn của lần đổi này thay cho lần trước, để hàng demo của nhiều mẫu không chồng lên nhau.
        const oldPosts = (await c.query("SELECT id, title FROM content_items WHERE kind = 'post' AND staged IN ('add', 'add_hidden')")).rows as { id: string; title: string }[];
        const dropped = await discardStaged(c);
        const own = await this.counts(c);
        if (clearOld) await stageRemoval(c);
        const postIds = importSample ? this.templates.newPostIds(templateSlug) : undefined;
        if (importSample) {
          await this.assertRoom(c, templateSlug, clearOld);
          written.push(...(await this.templates.copyInto(c, merchantId, templateSlug, { staged: true, checkRoom: true, postIds })));
        }
        const config = clearOld
          ? await this.fresh(c, draft.config, templateSlug, postIds)
          : await this.merge(c, relinkPosts(await this.ownConfig(c, draft), new Map(oldPosts.map((p) => [p.id, postIds?.get(p.title)]))), templateSlug, own, postIds);
        // Đổi nhiều mẫu liên tiếp vẫn quay về giao diện trước lần đổi đầu.
        await c.query(
          `UPDATE app_drafts SET
             undo_config = coalesce(undo_config, config),
             undo_template_id = CASE WHEN undo_config IS NULL THEN $3 ELSE undo_template_id END,
             config = $2, revision = revision + 1, updated_at = now()
           WHERE app_id = $1`,
          [appId, config, draft.templateId],
        );
        await c.query('UPDATE apps SET template_id = $2 WHERE id = $1', [appId, templateSlug]);
        unused = await this.media.dropUnused(c, dropped);
        return readDraft(c, appId);
      });
    } catch (e) {
      await this.media.removeFiles(merchantId, written);
      throw e;
    }
    await this.media.removeFiles(merchantId, unused);
    return result;
  }

  /** Về giao diện trước khi đổi mẫu và bỏ mọi nội dung đang chờ xuất bản. */
  async restore(merchantId: string, appId: string, body: unknown): Promise<DraftView> {
    const revision = (body as { revision?: unknown } | null | undefined)?.revision;
    if (!Number.isInteger(revision)) throw badRequest('Thiếu revision');
    let unused: string[] = [];
    const result = await this.db.withMerchant(merchantId, async (c) => {
      const draft = await this.lock(c, merchantId, appId, revision as number);
      if (!draft.restorable) throw new ApiError(HttpStatus.CONFLICT, 'NOTHING_TO_RESTORE', 'Không còn giao diện cũ để quay lại');
      const dropped = await discardStaged(c);
      // Giao diện cũ có thể đã được trả lại bằng nút Hoàn tác, chỉ còn nội dung đang chờ.
      await c.query('UPDATE apps a SET template_id = d.undo_template_id FROM app_drafts d WHERE a.id = $1 AND d.app_id = a.id AND d.undo_config IS NOT NULL', [appId]);
      await c.query('UPDATE app_drafts SET config = coalesce(undo_config, config), revision = revision + 1, updated_at = now() WHERE app_id = $1', [appId]);
      await forgetUndo(c, appId);
      unused = await this.media.dropUnused(c, dropped);
      return readDraft(c, appId);
    });
    await this.media.removeFiles(merchantId, unused);
    return result;
  }

  /**
   * Khóa bản nháp rồi mới so revision: hai người bấm cùng lúc thì người sau nhận 409, không ghi đè nhau.
   * Khóa thêm dòng shop như mọi thao tác nội dung và ảnh khác.
   */
  private async lock(c: PoolClient, merchantId: string, appId: string, revision: number): Promise<DraftView> {
    await c.query('SELECT 1 FROM app_drafts WHERE app_id = $1 FOR UPDATE', [appId]);
    const draft = await readDraft(c, appId);
    if (draft.revision !== revision) throw new ApiError(HttpStatus.CONFLICT, 'REVISION_CONFLICT', 'Bản nháp đã được sửa ở nơi khác, hãy tải lại');
    await c.query('SELECT 1 FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
    return draft;
  }

  /** Hạn mức tính theo số mục sau khi xuất bản: hàng cũ sắp gỡ nhường chỗ cho hàng demo. */
  private async assertRoom(c: PoolClient, slug: string, clearOld: boolean): Promise<void> {
    const leaving = new Map<string, number>(clearOld ? (await c.query("SELECT kind, count(*)::int AS n FROM content_items WHERE staged = 'remove' GROUP BY kind")).rows.map((r) => [r.kind, r.n]) : []);
    for (const [kind, n] of Object.entries(this.templates.contentCounts(slug))) {
      const adding = n - (leaving.get(kind) ?? 0);
      if (adding > 0) await this.entitlements.assertRoom(c, `items.${kind}` as LimitKey, adding);
    }
  }

  /** Lần đổi trước chọn bỏ dữ liệu cũ mà lần này giữ lại: ghép từ giao diện gốc của shop, vì bản nháp lúc đó không còn khối của shop. */
  private async ownConfig(c: PoolClient, draft: DraftView): Promise<AppConfig> {
    if (!draft.staged.remove) return draft.config;
    return (await c.query('SELECT coalesce(undo_config, config) AS config FROM app_drafts WHERE app_id = $1', [draft.appId])).rows[0].config;
  }

  /** Bỏ dữ liệu cũ: giao diện như cửa hàng mới tạo từ mẫu, chỉ giữ logo. Khối cũ có thể trỏ tới hàng sắp gỡ. */
  private async fresh(c: PoolClient, current: AppConfig, slug: string, postIds?: PostIds): Promise<AppConfig> {
    const { name } = (await c.query('SELECT name FROM merchants')).rows[0];
    const config = templateConfig(this.templates.get(slug), name, postIds);
    const logoUrl = current.theme?.logoUrl;
    const made = validateAppConfig(logoUrl ? { ...config, theme: { ...config.theme, logoUrl } } : config);
    if (!made.ok) throw new Error(`Mẫu ${slug} sai cấu hình: ${JSON.stringify(made.issues)}`);
    return made.config;
  }

  /** Số mục theo loại trong bản nháp: gồm hàng demo, không gồm hàng sắp gỡ. */
  private async counts(c: PoolClient): Promise<ContentCounts> {
    const { rows } = await c.query(
      `SELECT kind, count(*)::int AS total, (count(*) FILTER (WHERE visible OR staged = 'add'))::int AS visible
       FROM content_items WHERE trashed_at IS NULL AND staged IS DISTINCT FROM 'remove' GROUP BY kind`,
    );
    const of = (kind: string) => {
      const row = rows.find((r) => r.kind === kind);
      return { total: row?.total ?? 0, visible: row?.visible ?? 0 };
    };
    return Object.fromEntries(KINDS.map((k) => [k, of(k)])) as ContentCounts;
  }

  /** `own`: hàng của shop trước khi thêm demo. Shop chưa có hàng thì nhận trọn mẫu, dù vừa thêm hàng demo. */
  private async merge(c: PoolClient, config: AppConfig, slug: string, own: ContentCounts, postIds?: PostIds): Promise<AppConfig> {
    const current = validateAppConfig(config);
    if (!current.ok) throw badRequest('Giao diện đang sửa còn lỗi, hãy sửa trước khi đổi mẫu', current.issues);
    const counts = own.product.total || own.service.total ? await this.counts(c) : own;
    const { name } = (await c.query('SELECT name FROM merchants')).rows[0];
    const t = this.templates.get(slug);
    // Không nhập demo: vẫn đánh dấu lối tắt nào tới bài viết để applyTemplate bỏ đi.
    const template = validateAppConfig(templateConfig(t, t.name, postIds ?? this.templates.newPostIds(slug)));
    if (!template.ok) throw new Error(`Mẫu ${slug} sai cấu hình: ${JSON.stringify(template.issues)}`);
    const merged = validateAppConfig(applyTemplate(current.config, template.config, counts, name, !!postIds));
    if (!merged.ok) throw new Error(`Ghép mẫu ${slug} ra cấu hình sai: ${JSON.stringify(merged.issues)}`);
    return merged.config;
  }
}
