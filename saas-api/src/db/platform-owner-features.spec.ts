import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FEATURES } from '@saas/schema';

describe('S620 danh sách quyền chủ nền tảng', () => {
  it('SQL mở đúng mọi khóa FEATURES, giữ quyền thực thi hiện có', () => {
    const sql = readFileSync(join(__dirname, 'migrations/074_platform_owner_features.sql'), 'utf8');
    const list = sql.match(/unnest\(ARRAY\[([\s\S]*?)\]::text\[\]\)/)![1]!;
    expect([...list.matchAll(/'([^']+)'/g)].map(m => m[1]).sort()).toEqual(Object.keys(FEATURES).sort());
    expect(sql).not.toMatch(/\b(GRANT|REVOKE)\b/i);
  });
});
