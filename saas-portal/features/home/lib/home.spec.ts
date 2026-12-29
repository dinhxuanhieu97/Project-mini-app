import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deckOffset, swipeStep } from './deck';
import { addonPlans, freePlan, slides } from './home';

const api = (file: string) => readFileSync(join(__dirname, '../../../../saas-api/src', file), 'utf8');

describe('băng chuyền trang chủ', () => {
  it('đủ tám mẫu khác nhau trong Kho mẫu', () => {
    const catalog = [...api('templates/catalog.ts').matchAll(/\bslug:\s*'([^']+)'/g)].map((m) => m[1]);
    expect(slides).toHaveLength(8);
    expect(new Set(slides).size).toBe(8);
    expect(catalog).toEqual(expect.arrayContaining([...slides]));
  });

  it('mỗi vị trí có một máy giữa và hai máy mỗi bên, kể cả khi đi qua đầu danh sách', () => {
    const n = slides.length;
    for (let i = 0; i < n; i++) {
      const offsets = slides.map((_, j) => deckOffset(j, i, n));
      expect(offsets.slice(i).concat(offsets.slice(0, i))).toEqual([0, 1, 2, 3, 4, -3, -2, -1]);
    }
  });

  it('kéo ngắn trả máy về chỗ cũ, vuốt qua ngưỡng đi đúng một mẫu', () => {
    expect([-200, -40, -39, 0, 39, 40, 200].map(swipeStep)).toEqual([1, 1, 0, 0, 0, -1, -1]);
  });
});

it('hạn mức Miễn phí khớp từng loại tài nguyên trong gói của API', () => {
  const sql = api('db/migrations/015_plans_entitlements.sql');
  const json = /'free',\s*'Miễn phí',\s*'(\{[\s\S]*?\})'/.exec(sql)![1]!;
  expect(JSON.parse(json)).toMatchObject({
    storage_bytes: freePlan.storageBytes,
    'items.product': freePlan.products,
    'items.branch': freePlan.branches,
    'items.banner': freePlan.perKind,
    'items.service': freePlan.perKind,
    'items.promotion': freePlan.perKind,
    'items.post': freePlan.perKind,
    'items.category': freePlan.perKind,
  });
});

it('giá mua thêm khớp giá API đang bán', () => {
  const prices = new Map([...api('db/migrations/016_addons.sql').matchAll(/^\s*\('([a-z]+-[a-z0-9]+)',\s*'[^']+',\s*'[^']+',\s*\d+,\s*(\d+),/gm)].map((m) => [m[1]!, Number(m[2]) / 1000]));
  for (const file of readdirSync(join(__dirname, '../../../../saas-api/src/db/migrations')).filter((f) => f > '021_credit_invoices.sql').sort()) {
    const sql = api(`db/migrations/${file}`);
    for (const [, key, credit] of sql.matchAll(/^\s*VALUES \('((?:storage|branch)-[a-z0-9]+)', '[^']+', '[^']+', \d+, (\d+), \d+\)/gm)) prices.set(key!, Number(credit));
    for (const [, credit, key] of sql.matchAll(/^UPDATE addons SET price_credit = (\d+) WHERE key = '([^']+)';/gm)) prices.set(key!, Number(credit));
    for (const [, key] of sql.matchAll(/^UPDATE addons SET active = false WHERE key = '([^']+)';/gm)) prices.delete(key!);
  }
  expect(Object.fromEntries(Object.values(addonPlans).flat())).toEqual(Object.fromEntries(prices));
});
