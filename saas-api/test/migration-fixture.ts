import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { TEST_DB_ADMIN_URL } from './helpers';

/** Dựng trạng thái trước migration trong schema riêng, rollback cả schema khi xong. */
export async function testMigration(prefix: string, check: (c: Client, apply: () => Promise<void>) => Promise<void>) {
  const dir = join(__dirname, '../src/db/migrations');
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const at = files.findIndex((f) => f.startsWith(prefix + '_'));
  expect(at).toBeGreaterThan(0);
  const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query('CREATE SCHEMA migration_test');
    await c.query('SET LOCAL search_path = migration_test, pg_temp');
    const run = async (name: string) => {
      const sql = readFileSync(join(dir, name), 'utf8');
      await c.query(sql.replaceAll('SET search_path = public, pg_temp', 'SET search_path = migration_test, pg_temp'));
    };
    for (const name of files.slice(0, at)) await run(name);
    await check(c, () => run(files[at]!));
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}
