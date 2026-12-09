/**
 * Cấp hoặc thu quyền quản trị viên nền tảng. Chạy bằng quyền quản trị DB, ứng dụng không tự cấp được.
 *   pnpm platform-admin <email>            cấp quyền
 *   pnpm platform-admin <email> --revoke   thu quyền
 *   pnpm platform-admin --list             liệt kê
 */
import { Client } from 'pg';
import { config } from '../src/config';

export async function setPlatformAdmin(adminUrl: string, email: string, grant: boolean): Promise<string> {
  const c = new Client({ connectionString: adminUrl });
  await c.connect();
  try {
    const u = (await c.query('SELECT id FROM users WHERE email = $1', [email.trim().toLowerCase()])).rows[0];
    if (!u) throw new Error(`Không có tài khoản ${email}`);
    if (grant) await c.query('INSERT INTO platform_admins (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [u.id]);
    else await c.query('DELETE FROM platform_admins WHERE user_id = $1', [u.id]);
    return u.id;
  } finally {
    await c.end();
  }
}

async function main() {
  const [arg, flag] = process.argv.slice(2);
  if (!arg) throw new Error('Cách dùng: pnpm platform-admin <email> [--revoke] | --list');
  if (arg === '--list') {
    const c = new Client({ connectionString: config.databaseAdminUrl });
    await c.connect();
    const r = await c.query('SELECT u.email, p.created_at FROM platform_admins p JOIN users u ON u.id = p.user_id ORDER BY p.created_at');
    await c.end();
    for (const row of r.rows) console.log(`${row.email}\t${new Date(row.created_at).toISOString()}`);
    if (!r.rowCount) console.log('Chưa có quản trị viên nền tảng');
    return;
  }
  const grant = flag !== '--revoke';
  await setPlatformAdmin(config.databaseAdminUrl, arg, grant);
  console.log(grant ? `Đã cấp quyền quản trị nền tảng cho ${arg}` : `Đã thu quyền quản trị nền tảng của ${arg}`);
}

if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
