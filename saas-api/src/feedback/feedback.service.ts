import { requireFeature, shopFeatures } from '../common/features';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_FEEDBACK_TOPICS, FEEDBACK_STATUS_LABELS, FEEDBACK_TRANSITIONS,
  FeedbackInput, FeedbackSettings, FeedbackStatus, FeedbackUpdate,
} from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import type { ZodType } from 'zod';
import { enqueueFeedbackAlert } from '../alerts/enqueue';
import { ApiError, badRequest, notFound } from '../common/errors';
import { limitOffset, pageAt, readPaging } from '../common/paging';
import { IpLimiter } from '../common/ip-limiter';
import { assertLive } from '../content/content.service';
import { MediaService } from '../content/media.service';
import { DbService } from '../db/db.service';
import { newCode } from '../orders/code';
import { FEEDBACK_OPTIONS } from '../tokens';

export interface FeedbackOptions {
  perIp: number;
  uploadsPerIp: number;
  ipWindowSeconds: number;
  perPhonePerDay: number;
}

export class FeedbackRateLimit extends ApiError {
  constructor(readonly retryAfter: number) {
    super(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_FEEDBACK', 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.');
  }
}

interface Ticket {
  id: string;
  client_ref: string;
  code: string;
  topic: string;
  content: string;
  image_ids: string[];
  customer_name: string;
  customer_phone: string;
  status: FeedbackStatus;
  reply: string | null;
  created_at: Date;
  replied_at: Date | null;
  updated_at: Date;
}

const COLUMNS = 'id, client_ref, code, topic, content, image_ids, customer_name, customer_phone, status, reply, created_at, replied_at, updated_at';
const MISSING = 'Không tìm thấy phản ánh';

function parse<T>(schema: ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw badRequest('Kiểm tra lại thông tin phản ánh', parsed.error.issues.map((issue) => ({
    path: issue.path.filter((segment): segment is string | number => typeof segment !== 'symbol'),
    message: issue.message,
  })));
}

function receipt(row: Ticket) {
  return {
    code: row.code, topic: row.topic, content: row.content, imageIds: row.image_ids,
    status: row.status, reply: row.reply, createdAt: row.created_at.toISOString(),
    repliedAt: row.replied_at?.toISOString() ?? null,
  };
}

function manageView(row: Ticket) {
  return {
    ...receipt(row), id: row.id, updatedAt: row.updated_at.toISOString(),
    customer: { name: row.customer_name, phone: row.customer_phone },
  };
}

async function readSettings(c: PoolClient): Promise<FeedbackSettings> {
  const { rows } = await c.query<FeedbackSettings>('SELECT enabled, topics FROM feedback_settings');
  return rows[0] ?? { enabled: false, topics: [...DEFAULT_FEEDBACK_TOPICS] };
}

function assertEnabled(settings: FeedbackSettings) {
  if (!settings.enabled) {
    throw new ApiError(HttpStatus.CONFLICT, 'FEEDBACK_UNAVAILABLE', 'Đơn vị này chưa nhận phản ánh qua Mini App.');
  }
}

@Injectable()
export class FeedbackService {
  private readonly submissionLimiter: IpLimiter;
  private readonly uploadLimiter: IpLimiter;

  constructor(
    private readonly db: DbService,
    private readonly media: MediaService,
    @Inject(FEEDBACK_OPTIONS) private readonly opts: FeedbackOptions,
  ) {
    const tooMany = () => new FeedbackRateLimit(opts.ipWindowSeconds);
    this.submissionLimiter = new IpLimiter(opts.perIp, opts.ipWindowSeconds, tooMany);
    this.uploadLimiter = new IpLimiter(opts.uploadsPerIp, opts.ipWindowSeconds, tooMany);
  }

  settings(merchantId: string, publicRequest = false) {
    return this.db.withMerchant(merchantId, async (c) => {
      if (publicRequest) await assertLive(c, merchantId);
      const settings = await readSettings(c);
      return publicRequest && settings.enabled && !(await shopFeatures(c)).feedback ? { ...settings, enabled: false } : settings;
    });
  }

  saveSettings(merchantId: string, body: unknown) {
    const data = parse(FeedbackSettings, body);
    return this.db.withMerchant(merchantId, async (c) => {
      await c.query('SELECT 1 FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
      await c.query(
        `INSERT INTO feedback_settings (merchant_id, enabled, topics) VALUES ($1, $2, $3)
         ON CONFLICT (merchant_id) DO UPDATE SET enabled = EXCLUDED.enabled, topics = EXCLUDED.topics`,
        [merchantId, data.enabled, data.topics],
      );
      return data;
    });
  }

  upload(merchantId: string, ip: string, body: unknown) {
    this.uploadLimiter.hit(ip);
    return this.media.uploadFeedback(merchantId, body, async (c) => {
      await assertLive(c, merchantId);
      await requireFeature(c, 'feedback');
      assertEnabled(await readSettings(c));
    });
  }

  submit(merchantId: string, ip: string, body: unknown) {
    this.submissionLimiter.hit(ip);
    const data = parse(FeedbackInput, body);
    return this.db.withMerchant(merchantId, async (c) => {
      // Cùng thứ tự khóa với dọn ảnh và lưu cài đặt. Tránh gắn ảnh vừa xóa hoặc vừa được gắn vào phiếu khác.
      await c.query('SELECT 1 FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
      await assertLive(c, merchantId);
      await c.query('SELECT pg_advisory_xact_lock(33701, hashtext($1))', [`feedback-phone:${merchantId}:${data.customer.phone}`]);
      await c.query('SELECT pg_advisory_xact_lock(33702, hashtext($1))', [`feedback-ref:${merchantId}:${data.clientRef}`]);
      const existing = await c.query<Ticket>(`SELECT ${COLUMNS} FROM feedback_tickets WHERE client_ref = $1`, [data.clientRef]);
      if (existing.rows[0]) return receipt(existing.rows[0]);
      await requireFeature(c, 'feedback');

      const settings = await readSettings(c);
      assertEnabled(settings);
      if (!settings.topics.includes(data.topic)) {
        throw badRequest('Chọn chủ đề trong danh sách', [{ path: ['topic'], message: 'Chủ đề này không còn trong danh sách' }]);
      }
      const recent = await c.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM feedback_tickets
         WHERE customer_phone = $1 AND created_at > clock_timestamp() - interval '24 hours'`,
        [data.customer.phone],
      );
      if (recent.rows[0]!.n >= this.opts.perPhonePerDay) throw new FeedbackRateLimit(86400);

      if (data.imageIds.length) {
        const available = await c.query(
          `SELECT id FROM media m WHERE m.id = ANY($1::uuid[]) AND m.source = 'feedback'
           AND NOT EXISTS (SELECT 1 FROM feedback_tickets WHERE image_ids @> ARRAY[m.id])`,
          [data.imageIds],
        );
        if (available.rowCount !== data.imageIds.length) {
          throw badRequest('Ảnh không còn dùng được. Xóa ảnh đó hoặc tải lại.', [{ path: ['imageIds'], message: 'Kiểm tra lại ảnh đính kèm' }]);
        }
      }

      const id = uuidv7();
      for (let attempt = 0; attempt < 5; attempt++) {
        const result = await c.query<Ticket>(
          `INSERT INTO feedback_tickets (id, merchant_id, code, client_ref, topic, content, image_ids, customer_name, customer_phone, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, statement_timestamp(), statement_timestamp())
           ON CONFLICT (merchant_id, code) DO NOTHING RETURNING ${COLUMNS}`,
          [id, merchantId, newCode('PA'), data.clientRef, data.topic, data.content, data.imageIds, data.customer.name, data.customer.phone],
        );
        if (result.rows[0]) {
          await enqueueFeedbackAlert(c, merchantId, id);
          return receipt(result.rows[0]);
        }
      }
      throw new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'FEEDBACK_CODE_UNAVAILABLE', 'Chưa cấp được mã phản ánh. Bạn có thể thử gửi lại.');
    });
  }

  receiptByRef(merchantId: string, clientRef: string) {
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      const { rows } = await c.query<Ticket>(`SELECT ${COLUMNS} FROM feedback_tickets WHERE client_ref = $1`, [clientRef]);
      if (!rows[0]) throw notFound(MISSING);
      return receipt(rows[0]);
    });
  }

  async image(merchantId: string, ticket: { id: string } | { clientRef: string }, mediaId: string) {
    const publicRequest = 'clientRef' in ticket;
    const type = await this.db.withMerchant(merchantId, async (c) => {
      if (publicRequest) await assertLive(c, merchantId);
      const { rows } = await c.query<{ content_type: string }>(
        `SELECT m.content_type FROM media m JOIN feedback_tickets t ON t.merchant_id = m.merchant_id
         WHERE t.${publicRequest ? 'client_ref' : 'id'} = $1 AND m.id = $2
           AND m.source = 'feedback' AND t.image_ids @> ARRAY[m.id]`,
        [publicRequest ? ticket.clientRef : ticket.id, mediaId],
      );
      return rows[0]?.content_type;
    });
    if (!type) throw notFound('Không tìm thấy ảnh phản ánh');
    const data = await this.media.file(merchantId, mediaId);
    if (!data) throw notFound('Không tìm thấy ảnh phản ánh');
    return { type, data };
  }

  list(merchantId: string, status: FeedbackStatus | undefined, query: unknown) {
    const wanted = readPaging(query);
    return this.db.withMerchant(merchantId, async (c) => {
      const where = '($1::text IS NULL OR status = $1)';
      const count = await c.query<{ n: number }>(`SELECT count(*)::int AS n FROM feedback_tickets WHERE ${where}`, [status ?? null]);
      const at = pageAt(wanted, count.rows[0]!.n);
      const { rows } = await c.query<Ticket>(`SELECT ${COLUMNS} FROM feedback_tickets WHERE ${where} ORDER BY id DESC LIMIT $2 OFFSET $3`, [status ?? null, ...limitOffset(at)]);
      return { items: rows.map(manageView), ...at };
    });
  }

  summary(merchantId: string) {
    return this.db.withMerchant(merchantId, async (c) => {
      const count = await c.query<{ n: number }>("SELECT count(*)::int AS n FROM feedback_tickets WHERE status = 'new'");
      const { rows } = await c.query<Pick<Ticket, 'id' | 'code' | 'status'>>('SELECT id, code, status FROM feedback_tickets ORDER BY id DESC LIMIT 1');
      return { newCount: count.rows[0]!.n, latest: rows[0] };
    });
  }

  setStatus(merchantId: string, userId: string, id: string, body: unknown) {
    const data = parse(FeedbackUpdate, body);
    return this.db.withMerchant(merchantId, async (c) => {
      const { rows } = await c.query<{ status: FeedbackStatus }>('SELECT status FROM feedback_tickets WHERE id = $1 FOR UPDATE', [id]);
      if (!rows[0]) throw notFound(MISSING);
      const from = rows[0].status;
      if (!FEEDBACK_TRANSITIONS[from].includes(data.status)) {
        throw new ApiError(HttpStatus.CONFLICT, 'INVALID_TRANSITION',
          `Phản ánh đang ở trạng thái “${FEEDBACK_STATUS_LABELS[from]}”. Tải lại để xem trạng thái mới nhất.`);
      }
      const final = data.status === 'answered' || data.status === 'rejected';
      if (final && !data.reply) {
        throw badRequest('Nhập nội dung trả lời', [{ path: ['reply'], message: 'Nhập nội dung trả lời' }]);
      }
      const updated = await c.query<Ticket>(
        `UPDATE feedback_tickets SET status = $2, reply = $3, replied_by = $4,
         replied_at = CASE WHEN $3::text IS NULL THEN NULL ELSE statement_timestamp() END,
         updated_at = statement_timestamp() WHERE id = $1 RETURNING ${COLUMNS}`,
        [id, data.status, final ? data.reply : null, final ? userId : null],
      );
      return manageView(updated.rows[0]!);
    });
  }
}
