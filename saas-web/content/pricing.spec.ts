import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addons, freeLimits, vnd } from './pricing';

// Đối chiếu với dữ liệu hệ thống dùng thật (tài liệu không nằm trong repo).
const migration = (file: string) => readFileSync(join(__dirname, '../../saas-api/src/db/migrations', file), 'utf8');

describe('bảng giá trên trang giới thiệu khớp hệ thống', () => {
  it('tiện ích đúng khóa, tên và số Credit (016, 021 đổi đồng sang Credit)', () => {
    const rows = [...migration('016_addons.sql').matchAll(/^\s*\('([a-z]+-[a-z0-9]+)',\s*'([^']+)',\s*'[^']+',\s*\d+,\s*(\d+),/gm)].map((m) => ({
      key: m[1],
      name: m[2],
      credit: Number(m[3]) / 1000,
    }));
    expect(migration('021_credit_invoices.sql')).toContain('UPDATE addons SET price_credit = price_credit / 1000;');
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
