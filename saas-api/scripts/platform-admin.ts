/** Chỉ dùng bằng quyền chủ DB. Không cấp quyền mặc định khi gõ thiếu --role. */
import { PLATFORM_ROLES } from '@saas/schema';
import { Client } from 'pg';
import { adminUrl } from '../src/config';

const usage = 'Cách dùng: pnpm platform-admin <email> --role SUPER|FINANCE|SUPPORT|VIEWER hoặc <email> --revoke hoặc --list';

export async function setPlatformAdmin(url: string, email: string, grant: boolean, role?: string): Promise<string> {
  if (grant && !PLATFORM_ROLES.some((r) => r === role)) throw new Error(usage);
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    const u = (await c.query('SELECT id FROM users WHERE email=$1', [email.trim().toLowerCase()])).rows[0];
    if (!u) throw new Error('Không có tài khoản này');
    await c.query('SELECT platform_cli_staff($1,$2,$3)', [u.id, grant ? role : null,
      grant ? 'Cấp vai trò bằng lệnh platform-admin' : 'Thu quyền bằng lệnh platform-admin']);
    return u.id;
  } finally {
    await c.end();
  }
}

async function main() {
  const [arg, flag, role, ...extra] = process.argv.slice(2);
  if (!arg || extra.length) throw new Error(usage);
  if (arg === '--list' && !flag) {
    const c = new Client({ connectionString: adminUrl() });
    await c.connect();
    try {
      const r = await c.query('SELECT u.email, p.role, p.created_at FROM platform_admins p JOIN users u ON u.id=p.user_id ORDER BY p.created_at');
      for (const row of r.rows) console.log([row.email, row.role, new Date(row.created_at).toISOString()].join('\t'));
      if (!r.rowCount) console.log('Chưa có quản trị viên nền tảng');
    } finally {
      await c.end();
    }
    return;
  }
  if (flag !== '--role' && !(flag === '--revoke' && !role)) throw new Error(usage);
  await setPlatformAdmin(adminUrl(), arg, flag === '--role', role);
  console.log(flag === '--role' ? 'Đã đặt vai trò ' + role : 'Đã thu quyền quản trị nền tảng');
}

if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
