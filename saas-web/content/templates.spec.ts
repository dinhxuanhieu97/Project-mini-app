import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from './i18n/vi';
import { solidHeaders, templateBackdrop, templateIndustries, templates, templateShot, visibleTemplates } from './templates';

// Đối chiếu với Kho mẫu thật của hệ thống.
const source = (file: string) => readFileSync(join(__dirname, '../../saas-api/src/templates', file), 'utf8');
const main = source('catalog.ts');
/** Dòng `...tenMau,` là mẫu khai ở file riêng: thay bằng nội dung file ghi trong import. */
const catalog = main.replace(/^  \.\.\.(\w+),$/gm, (_, name: string) => source(`${new RegExp(`import \\{ ${name} \\} from '\\./([^']+)'`).exec(main)![1]}.ts`));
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
    const { cards, industries } = vi.templates;
    expect(Object.keys(cards).sort()).toEqual(templates.map((t) => t.slug).sort());
    expect(templates.map(({ slug, industry, color }) => ({ slug, ...cards[slug], industry: industries[industry], color }))).toEqual(real);
  });

  it('đầu trang tô màu khớp Kho mẫu', () => {
    const solid = catalog.split(/(?=slug: ')/).filter((part) => part.includes("headerVariant: 'h2'")).map((part) => /^slug: '([^']+)'/.exec(part)?.[1]);
    expect([...solidHeaders]).toEqual(solid);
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
    expect(list[0]).toEqual({ code: 'spa', count: 2 });
    expect(vi.templates.industries[list[0]!.code]).toBe('Spa / Salon');
  });
});

describe('mẫu đang hiện trên trang chủ', () => {
  it('xem Tất cả: 12 mẫu đầu (đủ hàng ở lưới 2, 3 và 4 cột), còn lại chờ bấm Xem thêm', () => {
    const view = visibleTemplates(null, false);
    expect(view.shown).toEqual(templates.slice(0, 12));
    expect(view.hidden).toBe(templates.length - 12);
  });

  it('đã bấm Xem thêm: hiện đủ', () => {
    const view = visibleTemplates(null, true);
    expect(view.shown).toHaveLength(templates.length);
    expect(view.hidden).toBe(0);
  });

  it('chọn ngành: hiện đủ mẫu ngành đó, không còn nút Xem thêm', () => {
    for (const industry of templateIndustries()) {
      const view = visibleTemplates(industry.code, false);
      expect(view.shown).toHaveLength(industry.count);
      expect(view.shown.every((t) => t.industry === industry.code)).toBe(true);
      expect(view.hidden).toBe(0);
    }
  });
});
