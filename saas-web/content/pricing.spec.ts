import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addons, freeLimits, vnd } from './pricing';

// Đối chiếu với dữ liệu hệ thống dùng thật (tài liệu không nằm trong repo).
const migrations = join(__dirname, '../../saas-api/src/db/migrations');
const migration = (file: string) => readFileSync(join(migrations, file), 'utf8');

describe('bảng giá trên trang giới thiệu khớp hệ thống', () => {
  it('tiện ích đúng khóa, tên và số Credit (016, 021 đổi đồng sang Credit, các migration sau đổi giá)', () => {
    const rows = [...migration('016_addons.sql').matchAll(/^\s*\('([a-z]+-[a-z0-9]+)',\s*'([^']+)',\s*'[^']+',\s*\d+,\s*(\d+),/gm)].map((m) => ({
      key: m[1],
      name: m[2],
      credit: Number(m[3]) / 1000,
    }));
    expect(migration('021_credit_invoices.sql')).toContain('UPDATE addons SET price_credit = price_credit / 1000;');
    // Migration đổi giá viết đúng dạng: UPDATE addons SET price_credit = <số> WHERE key = '<khóa>';
    for (const file of readdirSync(migrations).filter((f) => f.endsWith('.sql') && f > '021_credit_invoices.sql').sort())
      for (const [, credit, key] of migration(file).matchAll(/^UPDATE addons SET price_credit = (\d+) WHERE key = '([^']+)';/gm))
        rows.find((row) => row.key === key)!.credit = Number(credit);
    // 064: +20 GB thay chỗ +30 GB, món cũ ngừng bán.
    const swap = migration('064_storage_20gb.sql');
    const [, key, name, credit] = /VALUES \('([^']+)', '([^']+)', '[^']+', \d+, (\d+), \d+\)/.exec(swap)!;
    const [, stopped] = /UPDATE addons SET active = false WHERE key = '([^']+)'/.exec(swap)!;
    rows[rows.findIndex((row) => row.key === stopped)] = { key, name, credit: Number(credit) };
    expect(addons).toEqual(rows);
  });

  it('hạn mức gói Miễn phí (015)', () => {
    const limits = JSON.parse(/'free', 'Miễn phí',\s*'(\{[\s\S]*?\})'/.exec(migration('015_plans_entitlements.sql'))![1]!) as Record<string, number>;
    const expected = [`${limits.storage_bytes! / 1024 / 1024} MB`, `${limits['items.product']}`, `${limits['items.banner']} mỗi loại`, `${limits['items.branch']}`];
    expect(freeLimits.map((l) => l.value)).toEqual(expected);
  });

  it('1 Credit = 1.000đ', () => {
    expect(vnd(149)).toBe('149.000đ');
  });
});
