import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AppConfig, defaultAppConfig, validateAppConfig, type StagedCounts } from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { AUTH_OPTIONS, RUNTIME_VERSION } from '../tokens';
import type { AuthOptions } from '../auth/auth.service';
import { signPreviewToken } from './preview-token';
import { DbService } from '../db/db.service';
import { ApiError, badRequest, notFound } from '../common/errors';
import { MediaService } from '../content/media.service';
import { applyStaged, stagedCounts } from '../content/staged';
import { templateConfig, type PostIds, type TemplateDef } from '../templates/catalog';
import { takePublishSlot } from './publish-slot';

export interface DraftView {
  appId: string;
  revision: number;
  config: AppConfig;
  updatedAt: string;
  /** Mẫu đang dùng; null = cửa hàng không tạo từ mẫu. */
  templateId: string | null;
  /** Còn giữ giao diện trước khi đổi mẫu, hoặc còn nội dung chờ xuất bản, để quay lại (S169). */
  restorable: boolean;
  /** Nội dung chờ xuất bản từ lần đổi mẫu. */
  staged: StagedCounts;
}
export interface ReleaseView {
  id: string;
  version: number;
  runtimeVersion: number;
  createdAt: string;
  published: boolean;
}

@Injectable()
export class AppsService {
  constructor(
    private readonly db: DbService,
    @Inject(RUNTIME_VERSION) private readonly runtimeVersion: number,
    @Inject(AUTH_OPTIONS) private readonly auth: AuthOptions,
    private readonly media: MediaService,
  ) {}

  /** Mã để quét QR xem bản nháp trên điện thoại; sống 30 phút, chỉ đọc được bản nháp của đúng shop này. */
  async createPreviewToken(merchantId: string, appId: string): Promise<{ token: string; expiresAt: string }> {
    await this.db.withMerchant(merchantId, (c) => this.lockApp(c, appId, false));
    const { token, expiresAt } = signPreviewToken(this.auth.jwtSecret, merchantId, appId, this.auth.now?.() ?? new Date());
    return { token, expiresAt: expiresAt.toISOString() };
  }

  /**
   * Tạo merchant + Mini App + bản nháp (mặc định, hoặc theo mẫu) trong transaction đang mở
   * (transaction phải đặt app.merchant_id = merchantId để qua RLS).
   */
  async createMerchantInTx(c: PoolClient, merchantId: string, name: string, template?: TemplateDef, postIds?: PostIds): Promise<{ appId: string }> {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 120) throw badRequest('Tên cửa hàng 1–120 ký tự');
    const appId = uuidv7();
    const parsed = validateAppConfig(template ? templateConfig(template, trimmed, postIds) : defaultAppConfig(trimmed));
    if (!parsed.ok) throw new Error('Cấu hình khởi tạo không hợp lệ');
    await c.query('INSERT INTO merchants (id, name) VALUES ($1, $2)', [merchantId, trimmed]);
    await c.query(`INSERT INTO apps (id, merchant_id, kind, name, template_id) VALUES ($1, $2, 'miniapp', $3, $4)`, [appId, merchantId, trimmed, template?.slug ?? null]);
    await c.query('INSERT INTO app_drafts (app_id, merchant_id, config) VALUES ($1, $2, $3)', [appId, merchantId, parsed.config]);
    return { appId };
  }

  getDraft(merchantId: string, appId: string): Promise<DraftView> {
    return this.db.withMerchant(merchantId, (c) => readDraft(c, appId));
  }

  /** Lưu nháp với khóa lạc quan: revision gửi lên phải khớp, nếu không trả 409. */
  saveDraft(merchantId: string, appId: string, body: unknown): Promise<DraftView> {
    const b = body as { revision?: unknown; config?: unknown } | null;
    if (!b || !Number.isInteger(b.revision)) throw badRequest('Thiếu revision');
    const v = validateAppConfig(b.config);
    if (!v.ok) throw badRequest('Cấu hình không hợp lệ', v.issues);

    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(
        `UPDATE app_drafts SET config = $3, revision = revision + 1, updated_at = now()
         WHERE app_id = $1 AND revision = $2`,
        [appId, b.revision, v.config],
      );
      if (r.rowCount) {
        // Bấm Hoàn tác về đúng giao diện trước khi đổi mẫu cũng là quay lại mẫu cũ.
        const back = await c.query('SELECT undo_template_id FROM app_drafts WHERE app_id = $1 AND undo_config = config', [appId]);
        if (back.rows[0]) {
          await c.query('UPDATE apps SET template_id = $2 WHERE id = $1', [appId, back.rows[0].undo_template_id]);
          await forgetUndo(c, appId);
        }
        return readDraft(c, appId);
      }
      const exists = await c.query('SELECT revision FROM app_drafts WHERE app_id = $1', [appId]);
      if (!exists.rows[0]) throw notFound('Không tìm thấy ứng dụng');
      throw new ApiError(HttpStatus.CONFLICT, 'REVISION_CONFLICT', 'Bản nháp đã được sửa ở nơi khác, hãy tải lại', undefined);
    });
  }

  /**
   * Chụp bản nháp thành bản phát hành bất biến và đặt làm bản đang chạy.
   * `revision` là bản người dùng đã xem khi xác nhận; nháp đã đổi sau đó thì trả 409, không phát hành thứ họ chưa xem.
   */
  async publish(merchantId: string, userId: string, appId: string, body: unknown): Promise<ReleaseView> {
    const revision = (body as { revision?: unknown } | null | undefined)?.revision;
    if (!Number.isInteger(revision)) throw badRequest('Chưa rõ bản nháp cần xuất bản. Hãy tải lại trang rồi thử lại');
    let unused: string[] = [];
    const release = await this.db.withContext({ merchantId, userId }, async (c) => {
      const d = await c.query('SELECT revision, config FROM app_drafts WHERE app_id = $1 FOR UPDATE', [appId]);
      if (!d.rows[0]) throw notFound('Không tìm thấy ứng dụng');
      if (d.rows[0].revision !== revision) {
        throw new ApiError(HttpStatus.CONFLICT, 'REVISION_CONFLICT', 'Chưa xuất bản vì bản nháp vừa được sửa ở nơi khác. Hãy xem bản mới nhất rồi xuất bản lại');
      }
      const v = validateAppConfig(d.rows[0].config, { runtimeVersion: this.runtimeVersion });
      if (!v.ok) {
        throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'NOT_PUBLISHABLE', 'Bản nháp chưa thể xuất bản', v.issues);
      }
      await takePublishSlot(c, wantsReplace(body));
      const next = await c.query('SELECT coalesce(max(version), 0) + 1 AS v FROM app_releases WHERE app_id = $1', [appId]);
      const id = uuidv7();
      const ins = await c.query(
        `INSERT INTO app_releases (id, app_id, merchant_id, version, config, runtime_version)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, version, runtime_version, created_at`,
        [id, appId, merchantId, next.rows[0].v, v.config, this.runtimeVersion],
      );
      await c.query('UPDATE apps SET published_release_id = $1 WHERE id = $2', [id, appId]);
      // Đã cho khách xem giao diện mới: không còn chờ quay lại giao diện trước khi đổi mẫu.
      await forgetUndo(c, appId);
      // Khóa dòng shop như mọi thao tác nội dung và ảnh khác.
      await c.query('SELECT 1 FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
      unused = await this.media.dropUnused(c, await applyStaged(c));
      return toRelease(ins.rows[0], true);
    });
    await this.media.removeFiles(merchantId, unused);
    return release;
  }

  listReleases(merchantId: string, appId: string): Promise<ReleaseView[]> {
    return this.db.withMerchant(merchantId, async (c) => {
      const app = await this.lockApp(c, appId, false);
      const r = await c.query(
        'SELECT id, version, runtime_version, created_at FROM app_releases WHERE app_id = $1 ORDER BY version DESC',
        [appId],
      );
      return r.rows.map((row) => toRelease(row, row.id === app.published_release_id));
    });
  }

  async getRelease(merchantId: string, appId: string, version: number): Promise<ReleaseView & { config: unknown }> {
    if (!Number.isInteger(version) || version < 1) throw badRequest('version không hợp lệ');
    return this.db.withMerchant(merchantId, async (c) => {
      const app = await this.lockApp(c, appId, false);
      const r = await c.query('SELECT id, version, runtime_version, created_at, config FROM app_releases WHERE app_id = $1 AND version = $2', [appId, version]);
      const rel = r.rows[0];
      if (!rel) throw notFound('Không tìm thấy phiên bản');
      return { ...toRelease(rel, rel.id === app.published_release_id), config: rel.config };
    });
  }

  /** Quay lại một bản phát hành cũ (chỉ khi runtime hiện tại vẫn hỗ trợ cấu hình đó). */
  rollback(merchantId: string, userId: string, appId: string, version: number, body?: unknown): Promise<ReleaseView> {
    if (!Number.isInteger(version) || version < 1) throw badRequest('version không hợp lệ');
    return this.db.withContext({ merchantId, userId }, async (c) => {
      await this.lockApp(c, appId, true);
      const r = await c.query(
        'SELECT id, version, runtime_version, created_at, config FROM app_releases WHERE app_id = $1 AND version = $2',
        [appId, version],
      );
      const rel = r.rows[0];
      if (!rel) throw notFound('Không tìm thấy phiên bản');
      const v = validateAppConfig(rel.config, { runtimeVersion: this.runtimeVersion });
      if (!v.ok) throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'NOT_PUBLISHABLE', 'Phiên bản này không còn tương thích', v.issues);
      await takePublishSlot(c, wantsReplace(body));
      await c.query('UPDATE apps SET published_release_id = $1 WHERE id = $2', [rel.id, appId]);
      return toRelease(rel, true);
    });
  }

  private async lockApp(c: PoolClient, appId: string, forUpdate: boolean) {
    const r = await c.query(
      `SELECT id, published_release_id FROM apps WHERE id = $1 ${forUpdate ? 'FOR UPDATE' : ''}`,
      [appId],
    );
    if (!r.rows[0]) throw notFound('Không tìm thấy ứng dụng');
    return r.rows[0] as { id: string; published_release_id: string | null };
  }
}

/** Bản nháp hiện tại. Gọi trong transaction của shop (RLS che app của shop khác → 404). */
export async function readDraft(c: PoolClient, appId: string): Promise<DraftView> {
  const r = await c.query(
    `SELECT d.revision, d.config, d.updated_at, d.undo_config IS NOT NULL AS restorable, a.template_id
     FROM app_drafts d JOIN apps a ON a.id = d.app_id WHERE d.app_id = $1`,
    [appId],
  );
  const row = r.rows[0];
  if (!row) throw notFound('Không tìm thấy ứng dụng');
  const staged = await stagedCounts(c);
  return {
    appId,
    revision: row.revision,
    config: row.config,
    updatedAt: new Date(row.updated_at).toISOString(),
    templateId: row.template_id,
    restorable: row.restorable || staged.add + staged.remove > 0,
    staged,
  };
}
export const forgetUndo = (c: PoolClient, appId: string) =>
  c.query('UPDATE app_drafts SET undo_config = NULL, undo_template_id = NULL WHERE app_id = $1 AND undo_config IS NOT NULL', [appId]);
const wantsReplace = (body: unknown) => (body as { replaceOtherShop?: unknown } | null | undefined)?.replaceOtherShop === true;

function toRelease(row: any, published: boolean): ReleaseView {
  return {
    id: row.id,
    version: row.version,
    runtimeVersion: row.runtime_version,
    createdAt: new Date(row.created_at).toISOString(),
    published,
  };
}
