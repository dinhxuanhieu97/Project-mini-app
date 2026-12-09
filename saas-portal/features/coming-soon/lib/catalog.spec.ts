import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { COMING_SOON, findComingSoon } from './catalog';

describe('danh mục trang Đang phát triển', () => {
  it('slug duy nhất, chữ thường, không trùng route có sẵn', () => {
    const slugs = COMING_SOON.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.every((s) => /^[a-z]+$/.test(s))).toBe(true);
    const admin = join(__dirname, '../../../app/(admin)');
    const existing = readdirSync(admin).filter((n) => n !== '.DS_Store' && !n.startsWith('['));
    expect(slugs.filter((s) => existing.includes(s))).toEqual([]);
  });

  it('mỗi trang có tên, mô tả và ít nhất 3 việc dự kiến', () => {
    for (const p of COMING_SOON) {
      expect(p.title.trim()).not.toBe('');
      expect(p.tagline.trim()).not.toBe('');
      expect(p.plans.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('findComingSoon trả đúng trang, slug lạ thì undefined', () => {
    expect(findComingSoon('loyalty')?.title).toBe('Thẻ thành viên');
    expect(findComingSoon('khong-co')).toBeUndefined();
  });
});
