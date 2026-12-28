import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { parse } from '../auth/two-factor.service';
import { badRequest, notFound } from '../common/errors';
import { limitOffset, pageAt, readPaging } from '../common/paging';
import { fold } from '../content/product-csv';
import { DbService } from '../db/db.service';
import { forbidden, type PlatformContext } from './platform-admin.guard';

const Search = z
  .object({
    q: z.string().trim().max(254).optional(),
    plan: z
      .string()
      .regex(/^[a-z][a-z0-9_-]{1,30}$/)
      .optional(),
    page: z.unknown().optional(),
    size: z.unknown().optional(),
  })
  .strict();
const Users = Search.extend({
  unverified: z.boolean().optional(),
  disabled: z.boolean().optional(),
  noShop: z.boolean().optional(),
  inactive: z.boolean().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
const Shops = Search.extend({
  status: z.enum(['active', 'suspended', 'deleted']).optional(),
  published: z.boolean().optional(),
  expiring: z.boolean().optional(),
});

const userFields = `u.id,u.name,u.email,u.created_at AS "createdAt",u.email_verified_at IS NOT NULL AS verified,
  u.totp_enabled_at IS NOT NULL AS "twoFactorEnabled", u.last_seen_at AS "lastSeenAt", u.disabled_at AS "disabledAt",
  CASE WHEN u.locked_until > now() THEN u.locked_until END AS "lockedUntil",p.name AS plan,u.plan_key AS "planKey"`;
const shopFields = `m.id,m.name,m.status,m.created_at AS "createdAt",p.name AS plan,m.plan_key AS "planKey",
  m.plan_expires_at AS "expiresAt",app.published_release_id IS NOT NULL AS published`;
const shopFrom = `FROM merchants m JOIN plans p ON p.key=m.plan_key
  LEFT JOIN apps app ON app.merchant_id=m.id AND app.kind='miniapp'`;
const membership = `FROM merchant_members mm JOIN merchants m ON mm.merchant_id=m.id
  WHERE mm.user_id=u.id AND m.status<>'deleted'`;

@Injectable()
export class PlatformDirectoryService {
  constructor(private readonly db: DbService) {}

  private read<T>(a: PlatformContext, fn: (c: PoolClient) => Promise<T>) {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      if (!(await c.query("SELECT platform_can('customers.read') AS ok")).rows[0].ok) throw forbidden();
      return fn(c);
    });
  }

  overview(a: PlatformContext) {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const row = (await c.query('SELECT * FROM platform_overview()')).rows[0];
      return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v === null ? null : Number(v)]));
    });
  }

  search(a: PlatformContext, kind: 'users' | 'shops', body: unknown) {
    const paging = readPaging(body);
    const users = kind === 'users';
    const f = parse(Search.strip(), body);
    const args: unknown[] = [];
    const bind = (v: unknown) => '$' + args.push(v);
    const conditions: string[] = ["(SELECT platform_can('customers.read'))"];
    if (f.plan) conditions.push('p.key=' + bind(f.plan));
    if (f.q) {
      const q = bind('%' + fold(f.q).replace(/[\\%_]/g, (ch) => '\\' + ch) + '%');
      conditions.push(
        users
          ? `(fold_vi(u.name) LIKE ${q} OR u.email LIKE ${q})`
          : `(fold_vi(m.name) LIKE ${q} OR m.id::text LIKE ${q} OR m.id IN (SELECT mm.merchant_id FROM merchant_members mm JOIN users u
             ON u.id=mm.user_id WHERE mm.role='OWNER' AND (u.email LIKE ${q} OR fold_vi(u.name) LIKE ${q})))`,
      );
    }
    if (users) {
      const u = parse(Users, body);
      if (u.from && u.to && u.from > u.to) throw badRequest('Ngày kết thúc phải từ ngày bắt đầu trở đi');
      if (u.unverified) conditions.push('u.email_verified_at IS NULL');
      if (u.disabled) conditions.push('u.disabled_at IS NOT NULL');
      if (u.noShop) conditions.push(`NOT EXISTS (SELECT 1 ${membership})`);
      if (u.inactive) conditions.push(`coalesce(u.last_seen_at, u.created_at) < now()-interval '30 days'`);
      if (u.from) conditions.push(`u.created_at >= ${bind(u.from)}::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'`);
      if (u.to) conditions.push(`u.created_at < (${bind(u.to)}::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'`);
    } else {
      const m = parse(Shops, body);
      if (m.status) conditions.push('m.status=' + bind(m.status));
      if (m.published !== undefined)
        conditions.push('app.published_release_id IS ' + (m.published ? 'NOT ' : '') + 'NULL');
      if (m.expiring)
        conditions.push(
          "m.status<>'deleted' AND m.plan_expires_at>now() AND m.plan_expires_at<=now()+interval '7 days'",
        );
    }
    const from = users ? 'FROM users u JOIN plans p ON p.key=u.plan_key' : shopFrom;
    const where = from + ' WHERE ' + conditions.join(' AND ');
    const fields = users
      ? `${userFields}, (SELECT count(*)::int ${membership}) AS "shopCount"`
      : `${shopFields}, ARRAY(SELECT u.email FROM merchant_members mm JOIN users u ON mm.user_id=u.id
          WHERE mm.merchant_id=m.id AND mm.role='OWNER' ORDER BY mm.created_at,u.id) AS owners`;
    const alias = users ? 'u' : 'm';
    return this.read(a, async (c) => {
      const page = pageAt(paging, (await c.query('SELECT count(*)::int AS n ' + where, args)).rows[0].n);
      const items = (
        await c.query(
          `SELECT ${fields} ${where} ORDER BY ${alias}.created_at DESC,${alias}.id DESC
        LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
          [...args, ...limitOffset(page)],
        )
      ).rows;
      const plans = (await c.query('SELECT key,name FROM plans ORDER BY key')).rows;
      return { ...page, items, plans };
    });
  }

  user(a: PlatformContext, id: string) {
    return this.read(a, async (c) => {
      const user = (
        await c.query(
          `SELECT ${userFields},u.disabled_reason AS "disabledReason",
        u.password_hash IS NOT NULL AS "hasPassword",u.pending_email AS "pendingEmail",platform_providers(u.id) AS providers,
        EXISTS(SELECT FROM platform_admins WHERE user_id=u.id) AS staff,
        (SELECT require_2fa FROM platform_settings) AS "require2fa"
        FROM users u JOIN plans p ON p.key=u.plan_key WHERE u.id=$1 AND (SELECT platform_can('customers.read'))`,
          [id],
        )
      ).rows[0];
      if (!user) throw notFound('Không tìm thấy tài khoản');
      const shops = (
        await c.query(
          `SELECT m.id,m.name,m.status,mm.role FROM merchant_members mm JOIN merchants m ON m.id=mm.merchant_id
        WHERE mm.user_id=$1 ORDER BY mm.created_at,m.id`,
          [id],
        )
      ).rows;
      return { ...user, shops };
    });
  }

  notes(a: PlatformContext, id: string, query: unknown) {
    const paging = readPaging(query);
    return this.read(a, async (c) => {
      const total = (await c.query('SELECT count(*)::int AS n FROM platform_user_notes WHERE user_id=$1', [id])).rows[0].n;
      const page = pageAt(paging, total);
      const items = (
        await c.query(
          `SELECT id,author_name AS author,body,created_at AS "createdAt" FROM platform_user_notes WHERE user_id=$1
        ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3`,
          [id, ...limitOffset(page)],
        )
      ).rows;
      return { ...page, items };
    });
  }

  history(a: PlatformContext, id: string, query: unknown) {
    const paging = readPaging(query);
    return this.read(a, async (c) => {
      const run = async (size: number, offset: number) =>
        (await c.query('SELECT * FROM platform_user_history($1,$2,$3)', [id, size, offset])).rows;
      // Tổng đi kèm từng dòng, nên trang vượt quá (không có dòng) thì đếm từ dòng đầu rồi lấy trang cuối.
      const total = Number((await run(1, 0))[0]?.total ?? 0);
      const page = pageAt(paging, total);
      const items = (await run(...(limitOffset(page) as [number, number]))).map(({ total: _, ...row }) => row);
      return { ...page, items };
    });
  }

  shop(a: PlatformContext, id: string) {
    return this.read(a, async (c) => {
      const shop = (
        await c.query(
          `SELECT ${shopFields},m.suspended_at AS "suspendedAt",m.suspended_reason AS "suspendedReason",
        CASE WHEN (SELECT platform_can('money.read')) THEN coalesce(w.balance,0) END AS balance
        ${shopFrom} LEFT JOIN wallets w ON w.merchant_id=m.id WHERE m.id=$1`,
          [id],
        )
      ).rows[0];
      if (!shop) throw notFound('Không tìm thấy cửa hàng');
      const members = (
        await c.query(
          `SELECT u.id,u.name,u.email,mm.role,mm.created_at AS "joinedAt"
        FROM merchant_members mm JOIN users u ON u.id=mm.user_id WHERE mm.merchant_id=$1
        ORDER BY mm.role='OWNER' DESC,mm.created_at,u.id`,
          [id],
        )
      ).rows;
      return { ...shop, members };
    });
  }
}
