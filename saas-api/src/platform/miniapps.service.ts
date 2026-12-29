import { HttpStatus, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { parse } from '../auth/two-factor.service';
import { ApiError, notFound } from '../common/errors';
import { limitOffset, pageAt, readPaging } from '../common/paging';
import { DbService } from '../db/db.service';
import { forbidden, type PlatformContext } from './platform-admin.guard';

const Status = z.enum(['need_help', 'helping', 'ok']);
const Support = z.object({
  version: z.string().regex(/^[1-9]\d{0,9}:\d{1,10}$/),
  status: Status,
  note: z.string().max(2000).regex(/^[^\0]*$/),
}).strict();
const Search = z.object({
  q: z.string().trim().max(254).regex(/^[^\0]*$/).default(''),
  status: Status.or(z.literal('new')).optional(),
  page: z.unknown().optional(),
  size: z.unknown().optional(),
  countsOnly: z.literal('1').optional(),
}).strict();

@Injectable()
export class PlatformMiniappsService {
  constructor(private readonly db: DbService) {}

  private async run<T>(a: PlatformContext, fn: (c: PoolClient) => Promise<T>) {
    try {
      return await this.db.withPlatform(a.userId, a.ip, fn);
    } catch (error) {
      switch ((error as { code?: string }).code) {
        case '42501': throw forbidden();
        case 'P0002': throw notFound('Không tìm thấy cửa hàng');
        case 'PA009': throw new ApiError(HttpStatus.CONFLICT, 'REVISION_CONFLICT', 'Mini App hoặc ghi chú đã thay đổi. Hãy tải lại trước khi lưu.');
        default: throw error;
      }
    }
  }

  list(a: PlatformContext, query: unknown) {
    const f = parse(Search, query);
    const paging = readPaging(query);
    return this.run(a, async (c) => {
      const counts = { new: 0, need_help: 0, helping: 0, ok: 0 };
      const groups = await c.query<{ status: keyof typeof counts; n: number }>(
        'SELECT status,count(*)::int AS n FROM platform_miniapp_list($1) GROUP BY status', [f.q],
      );
      for (const { status, n } of groups.rows) counts[status] = n;
      if (f.countsOnly) return { counts };
      const page = pageAt(paging, f.status ? counts[f.status] : Object.values(counts).reduce((sum, n) => sum + n, 0));
      const { rows } = await c.query(
        `SELECT p.*, (SELECT count(*)::int FROM jsonb_each(platform_miniapp_detail(p.id)->'checks')
                     WHERE value='false'::jsonb) AS missing
         FROM (SELECT * FROM platform_miniapp_list($1) WHERE $2::text IS NULL OR status=$2
               ORDER BY "publishedAt" DESC,id LIMIT $3 OFFSET $4) p ORDER BY "publishedAt" DESC,id`,
        [f.q, f.status ?? null, ...limitOffset(page)],
      );
      return { ...page, counts, items: rows };
    });
  }

  private async read(c: PoolClient, id: string) {
    const { rows } = await c.query('SELECT platform_miniapp_detail($1) AS detail', [id]);
    if (!rows[0].detail) throw notFound('Không tìm thấy cửa hàng');
    return rows[0].detail;
  }

  detail(a: PlatformContext, id: string) {
    return this.run(a, (c) => this.read(c, id));
  }

  support(a: PlatformContext, id: string, body: unknown) {
    const { version, status, note } = parse(Support, body);
    return this.run(a, async (c) => {
      await c.query('SELECT platform_miniapp_support($1,$2,$3,$4)', [id, version, status, note]);
      return this.read(c, id);
    });
  }
}
