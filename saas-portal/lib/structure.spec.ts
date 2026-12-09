import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * S103: Portal chia theo nghiệp vụ (ARCHITECTURE_TEMPLATE.md mục 4).
 * Màn hình, logic của một nghiệp vụ nằm ở `features/<feature>/`; `components/` chỉ còn giao diện dùng chung.
 */
const PORTAL = join(__dirname, '..');
const entries = (dir: string) => readdirSync(join(PORTAL, dir)).filter((n) => n !== '.DS_Store');

describe('cấu trúc thư mục Portal', () => {
  it('components/ chỉ có ui/ và layout/, không có file màn hình ở gốc', () => {
    expect(entries('components').sort()).toEqual(['layout', 'ui']);
  });

  it('mỗi feature chỉ có components/ và lib/', () => {
    for (const f of entries('features')) {
      expect(statSync(join(PORTAL, 'features', f)).isDirectory()).toBe(true);
      expect(entries(`features/${f}`).every((n) => n === 'components' || n === 'lib')).toBe(true);
    }
  });

  /** S128: Shell dựng một lần ở `app/(admin)/layout.tsx`; trang tự bọc Shell thì khung bị dựng lại mỗi lần chuyển trang. */
  it('chỉ app/(admin)/layout.tsx dùng Shell; không page.tsx nào tự bọc <Shell>', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const n of entries(dir)) {
        const rel = `${dir}/${n}`;
        if (statSync(join(PORTAL, rel)).isDirectory()) walk(rel);
        else if (/\.tsx?$/.test(n)) files.push(rel);
      }
    };
    walk('app');
    const users = files.filter((f) => /components\/layout\/Shell['"]/.test(readFileSync(join(PORTAL, f), 'utf8')));
    expect(users).toEqual(['app/(admin)/layout.tsx']);
  });
});
