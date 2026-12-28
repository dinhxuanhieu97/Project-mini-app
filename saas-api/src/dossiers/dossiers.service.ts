import { requireFeature } from '../common/features';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DOSSIER_NOTE_REQUIRED, DossierInput, DossierLookupInput, DossierStatus,
  type DossierImportResult, type DossierLookupResult, type ManageDossier,
} from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { z, type ZodType } from 'zod';
import { ApiError, badRequest, notFound } from '../common/errors';
import { limitOffset, pageAt, readPaging } from '../common/paging';
import { IpLimiter } from '../common/ip-limiter';
import { assertLive } from '../content/content.service';
import { fold } from '../content/product-csv';
import { DbService } from '../db/db.service';
import { DOSSIER_OPTIONS } from '../tokens';
import { dossierColumnLabel, readDossierCsv, type DossierRow } from './dossier-csv';

export interface DossierOptions {
  /** Số lần tra mỗi IP trong một cửa sổ. */
  perIp: number;
  ipWindowSeconds: number;
  /** Sai 4 số cuối bấy nhiêu lần liên tiếp thì khóa mã đó. */
  failuresPerCode: number;
  lockSeconds: number;
}

export class DossierLookupLimit extends ApiError {
  constructor(readonly retryAfter: number) {
    super(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_LOOKUPS', 'Bạn đã tra quá nhiều lần. Vui lòng thử lại sau ít phút.');
  }
}

const NOT_MATCHED = 'Không tìm thấy hồ sơ khớp mã biên nhận và 4 số cuối điện thoại. Kiểm tra lại giấy biên nhận; nếu đã nhập sai nhiều lần, thử lại sau 1 giờ hoặc hỏi đơn vị.';
const notMatched = () => new ApiError(HttpStatus.NOT_FOUND, 'DOSSIER_NOT_FOUND', NOT_MATCHED);
const codeTaken = () => new ApiError(HttpStatus.CONFLICT, 'DOSSIER_CODE_TAKEN', 'Mã biên nhận này đã có',
  [{ path: ['code'], message: 'Mã biên nhận này đã có. Mở hồ sơ đó để sửa, hoặc kiểm tra lại mã.' }]);

interface Row {
  id: string;
  receipt_code: string;
  procedure_name: string;
  received_on: string;
  due_on: string | null;
  status: DossierStatus;
  note: string | null;
  applicant_name: string | null;
  phone_last4: string;
  created_at: Date;
  updated_at: Date;
}

// Ngày trả về dạng chuỗi YYYY-MM-DD, không qua múi giờ của Node.
const COLUMNS = `id, receipt_code, procedure_name, received_on::text AS received_on, due_on::text AS due_on, status, note,
  applicant_name, phone_last4, created_at, updated_at`;
const MISSING = 'Không tìm thấy hồ sơ';

function parse<T>(schema: ZodType<T>, input: unknown, message = 'Kiểm tra lại thông tin hồ sơ'): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw badRequest(message, parsed.error.issues.map((issue) => ({
    path: issue.path.filter((segment): segment is string | number => typeof segment !== 'symbol'),
    message: issue.message,
  })));
}

function publicView(row: Row): DossierLookupResult {
  return {
    code: row.receipt_code, procedureName: row.procedure_name, status: row.status,
    receivedOn: row.received_on, dueOn: row.due_on, note: row.note, updatedAt: row.updated_at.toISOString(),
  };
}

function manageView(row: Row): ManageDossier {
  return {
    ...publicView(row), id: row.id, applicantName: row.applicant_name, phoneLast4: row.phone_last4,
    createdAt: row.created_at.toISOString(),
  };
}

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === '23505';
const ImportInput = z.object({ csv: z.string().max(400_000, 'File quá lớn'), apply: z.boolean().default(false) }).strict();
const ListQuery = z.object({
  status: DossierStatus.optional(),
  q: z.string().trim().max(80).optional(),
});

@Injectable()
export class DossiersService {
  private readonly lookupLimiter: IpLimiter;

  constructor(
    private readonly db: DbService,
    @Inject(DOSSIER_OPTIONS) private readonly opts: DossierOptions,
  ) {
    this.lookupLimiter = new IpLimiter(opts.perIp, opts.ipWindowSeconds, () => new DossierLookupLimit(opts.ipWindowSeconds));
  }

  async lookup(merchantId: string, ip: string, body: unknown): Promise<DossierLookupResult> {
    this.lookupLimiter.hit(ip);
    const data = parse(DossierLookupInput, body, 'Kiểm tra lại mã biên nhận và 4 số cuối điện thoại');
    // Lần sai phải được ghi lại, nên kết quả trả ra khỏi transaction rồi mới báo lỗi (ném lỗi bên trong sẽ hoàn tác bộ đếm).
    const found = await this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      await requireFeature(c, 'dossiers');
      const { rows } = await c.query<Row & { phone_last4: string; lookup_failures: number; in_window: boolean }>(
        `SELECT ${COLUMNS}, lookup_failures,
           coalesce(lookup_failed_at > clock_timestamp() - make_interval(secs => $2), false) AS in_window
         FROM dossiers WHERE receipt_code = $1 FOR UPDATE`,
        [data.code, this.opts.lockSeconds],
      );
      const row = rows[0];
      if (!row) return null;
      const failures = row.in_window ? row.lookup_failures : 0;
      if (failures >= this.opts.failuresPerCode) return null;
      if (row.phone_last4 !== data.phoneLast4) {
        await c.query(
          `UPDATE dossiers SET lookup_failures = $2,
             lookup_failed_at = CASE WHEN $3 THEN lookup_failed_at ELSE clock_timestamp() END
           WHERE id = $1`,
          [row.id, failures + 1, row.in_window],
        );
        return null;
      }
      if (row.lookup_failures) {
        await c.query('UPDATE dossiers SET lookup_failures = 0, lookup_failed_at = NULL WHERE id = $1', [row.id]);
      }
      return publicView(row);
    });
    if (!found) throw notMatched();
    return found;
  }

  list(merchantId: string, query: unknown) {
    const q = parse(ListQuery, query, 'Bộ lọc hồ sơ không hợp lệ');
    const wanted = readPaging(query);
    const like = q.q ? `%${fold(q.q).replace(/[\\%_]/g, (ch) => '\\' + ch)}%` : null;
    return this.db.withMerchant(merchantId, async (c) => {
      const from = `FROM dossiers WHERE ($1::text IS NULL OR status = $1)
        AND ($2::text IS NULL OR lower(receipt_code) LIKE $2 OR fold_vi(applicant_name) LIKE $2)`;
      const args = [q.status ?? null, like];
      const count = await c.query<{ n: number }>(`SELECT count(*)::int AS n ${from}`, args);
      const at = pageAt(wanted, count.rows[0]!.n);
      const { rows } = await c.query<Row>(`SELECT ${COLUMNS} ${from} ORDER BY id DESC LIMIT $3 OFFSET $4`, [...args, ...limitOffset(at)]);
      return { items: rows.map(manageView), ...at };
    });
  }

  async create(merchantId: string, userId: string, body: unknown): Promise<ManageDossier> {
    const d = parse(DossierInput, body);
    try {
      return await this.db.withMerchant(merchantId, async (c) => {
        const { rows } = await c.query<Row>(
          `INSERT INTO dossiers (id, merchant_id, receipt_code, procedure_name, received_on, due_on, status, note, applicant_name, phone_last4, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING ${COLUMNS}`,
          [uuidv7(), merchantId, d.code, d.procedureName, d.receivedOn, d.dueOn, d.status, d.note, d.applicantName, d.phoneLast4, userId],
        );
        return manageView(rows[0]!);
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw codeTaken();
      throw e;
    }
  }

  async update(merchantId: string, userId: string, id: string, body: unknown): Promise<ManageDossier> {
    const d = parse(DossierInput, body);
    try {
      return await this.db.withMerchant(merchantId, async (c) => {
        const { rows } = await c.query<Row>(
          `UPDATE dossiers SET receipt_code = $2, procedure_name = $3, received_on = $4, due_on = $5, status = $6, note = $7,
             applicant_name = $8, phone_last4 = $9, updated_by = $10, updated_at = statement_timestamp(),
             lookup_failures = CASE WHEN phone_last4 = $9 THEN lookup_failures ELSE 0 END,
             lookup_failed_at = CASE WHEN phone_last4 = $9 THEN lookup_failed_at ELSE NULL END
           WHERE id = $1 RETURNING ${COLUMNS}`,
          [id, d.code, d.procedureName, d.receivedOn, d.dueOn, d.status, d.note, d.applicantName, d.phoneLast4, userId],
        );
        if (!rows[0]) throw notFound(MISSING);
        return manageView(rows[0]);
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw codeTaken();
      throw e;
    }
  }

  remove(merchantId: string, id: string) {
    return this.db.withMerchant(merchantId, async (c) => {
      const { rowCount } = await c.query('DELETE FROM dossiers WHERE id = $1', [id]);
      if (!rowCount) throw notFound(MISSING);
    });
  }

  /** Xem trước (apply = false) hoặc ghi thật. Có lỗi thì không ghi dòng nào. Trùng mã với hồ sơ đã có thì cập nhật. */
  import(merchantId: string, userId: string, body: unknown): Promise<DossierImportResult> {
    const input = parse(ImportInput, body, 'Không đọc được file');
    const parsed = readDossierCsv(input.csv);
    const result: DossierImportResult = {
      applied: false, created: 0, updated: 0, unchanged: 0, ignoredColumns: parsed.ignored, errors: parsed.errors,
    };
    if (result.errors.length) return Promise.resolve(result);

    return this.db.withMerchant(merchantId, async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(34501, hashtext($1))', [`dossier-import:${merchantId}`]);
      const existing = await this.byCodes(c, parsed.rows.map((r) => r.value.code));
      const writes: { row: DossierRow; merged: ReturnType<typeof merge>; current?: Row }[] = [];
      for (const row of parsed.rows) {
        const current = existing.get(row.value.code);
        const merged = merge(row, current);
        // Cột vắng mặt lấy giá trị cũ, nên kiểm lại sau khi gộp.
        if (DOSSIER_NOTE_REQUIRED.includes(merged.status) && !merged.note) {
          result.errors.push({ line: row.line, column: dossierColumnLabel('note'), message: 'Trạng thái này cần lời nhắn cho người dân.' });
        }
        if (merged.dueOn && merged.dueOn < merged.receivedOn) {
          result.errors.push({ line: row.line, column: dossierColumnLabel('dueOn'), message: 'Ngày hẹn trả không được trước ngày nhận' });
        }
        if (!current) result.created++;
        else if (same(merged, current)) result.unchanged++;
        else result.updated++;
        writes.push({ row, merged, current });
      }
      if (result.errors.length) {
        result.created = result.updated = result.unchanged = 0;
        return result;
      }
      if (!input.apply) return result;
      for (const { merged, current } of writes) {
        if (!current) {
          await c.query(
            `INSERT INTO dossiers (id, merchant_id, receipt_code, procedure_name, received_on, due_on, status, note, applicant_name, phone_last4, updated_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [uuidv7(), merchantId, merged.code, merged.procedureName, merged.receivedOn, merged.dueOn, merged.status, merged.note, merged.applicantName, merged.phoneLast4, userId],
          );
        } else if (!same(merged, current)) {
          await c.query(
            `UPDATE dossiers SET procedure_name = $2, received_on = $3, due_on = $4, status = $5, note = $6, applicant_name = $7,
               phone_last4 = $8, updated_by = $9, updated_at = statement_timestamp(),
               lookup_failures = CASE WHEN phone_last4 = $8 THEN lookup_failures ELSE 0 END,
               lookup_failed_at = CASE WHEN phone_last4 = $8 THEN lookup_failed_at ELSE NULL END
             WHERE id = $1`,
            [current.id, merged.procedureName, merged.receivedOn, merged.dueOn, merged.status, merged.note, merged.applicantName, merged.phoneLast4, userId],
          );
        }
      }
      result.applied = true;
      return result;
    });
  }

  private async byCodes(c: PoolClient, codes: string[]): Promise<Map<string, Row>> {
    if (!codes.length) return new Map();
    const { rows } = await c.query<Row>(`SELECT ${COLUMNS} FROM dossiers WHERE receipt_code = ANY($1::text[]) FOR UPDATE`, [codes]);
    return new Map(rows.map((r) => [r.receipt_code, r]));
  }
}

/** Cột không có trong file thì giữ giá trị cũ (hoặc mặc định khi thêm mới). */
function merge(row: DossierRow, current?: Row) {
  const v = row.value;
  return {
    code: v.code,
    procedureName: v.procedureName,
    receivedOn: v.receivedOn,
    dueOn: v.dueOn !== undefined ? v.dueOn : current?.due_on ?? null,
    status: v.status ?? current?.status ?? 'received',
    note: v.note !== undefined ? v.note : current?.note ?? null,
    applicantName: v.applicantName !== undefined ? v.applicantName : current?.applicant_name ?? null,
    phoneLast4: v.phoneLast4,
  };
}

function same(m: ReturnType<typeof merge>, r: Row): boolean {
  return m.procedureName === r.procedure_name && m.receivedOn === r.received_on && m.dueOn === r.due_on
    && m.status === r.status && m.note === r.note && m.applicantName === r.applicant_name && m.phoneLast4 === r.phone_last4;
}
