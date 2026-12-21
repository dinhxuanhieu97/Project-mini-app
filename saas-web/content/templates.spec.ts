import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { templateBackdrop, templateIndustries, templates, templateShot } from './templates';

// Đối chiếu với Kho mẫu thật của hệ thống.
const catalog = readFileSync(join(__dirname, '../../saas-api/src/templates/catalog.ts'), 'utf8');
const real = [...catalog.matchAll(/slug: '([^']+)', name: '([^']+)', industry: '([^']+)',\s*\n\s*summary: '([^']+)',\s*\n\s*color: '([^']+)'/g)].map((m) => ({
  slug: m[1],
  name: m[2],
  industry: m[3],
  summary: m[4],
  color: m[5],
}));

describe('danh sách mẫu trên trang chủ khớp Kho mẫu', () => {
  it('đủ mẫu, đúng thứ tự, tên, ngành, mô tả và màu', () => {
    expect(real.length).toBeGreaterThan(0);
    expect(templates).toEqual(real);
  });

  it('mẫu nào cũng có ảnh điện thoại và ảnh nền', () => {
    for (const t of templates) {
      expect(existsSync(join(__dirname, '../public', templateShot(t.slug)))).toBe(true);
      expect(existsSync(join(__dirname, '../public', templateBackdrop(t.slug)))).toBe(true);
    }
  });

  it('ngành theo thứ tự xuất hiện, đếm đúng số mẫu', () => {
    const list = templateIndustries();
    expect(list.reduce((sum, i) => sum + i.count, 0)).toBe(templates.length);
    expect(list[0]).toEqual({ name: 'Spa / Salon', count: 1 });
  });
});
