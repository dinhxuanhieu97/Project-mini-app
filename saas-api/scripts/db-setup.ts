/**
 * Chỉ dùng cho LOCAL: tạo role ứng dụng (không BYPASSRLS), DB dev + test, rồi chạy migration.
 * Mật khẩu role lấy từ DATABASE_URL (xem .env.example), không ghi cứng ở đây.
 */
import { Client } from 'pg';
import { migrate } from '../src/db/migrate';

if (process.env.NODE_ENV === 'production') {
  console.error('db-setup chỉ dành cho local.');
  process.exit(1);
}

const appUrl = new URL(process.env.DATABASE_URL ?? 'postgres://saas_app:saas_app_local@localhost:5432/saas_miniapp_dev');
const adminBase = new URL(process.env.DATABASE_ADMIN_URL ?? 'postgres://localhost:5432/saas_miniapp_dev');
const role = decodeURIComponent(appUrl.username);
const password = decodeURIComponent(appUrl.password);
const databases = ['saas_miniapp_dev', 'saas_miniapp_test'];

function urlFor(db: string): string {
  const u = new URL(adminBase.toString());
  u.pathname = `/${db}`;
  return u.toString();
}

async function main() {
  if (!/^[a-z_][a-z0-9_]*$/.test(role)) throw new Error('Tên role không hợp lệ');
  const admin = new Client({ connectionString: urlFor('postgres') });
  await admin.connect();
  try {
    const exists = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
    const pw = password.replace(/'/g, "''");
    if (exists.rowCount === 0) {
      await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${pw}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`);
      console.log(`Tạo role ${role}`);
    } else {
      await admin.query(`ALTER ROLE ${role} LOGIN PASSWORD '${pw}' NOSUPERUSER NOBYPASSRLS`);
    }
    for (const db of databases) {
      const has = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [db]);
      if (has.rowCount === 0) {
        await admin.query(`CREATE DATABASE ${db}`);
        console.log(`Tạo database ${db}`);
      }
    }
  } finally {
    await admin.end();
  }
  for (const db of databases) {
    const applied = await migrate(urlFor(db));
    console.log(`${db}: ${applied.length ? applied.join(', ') : 'đã cập nhật'}`);
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
