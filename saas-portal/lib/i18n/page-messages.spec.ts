import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { baseMessages, builderMessages, homeMessages, overviewMessages, templateMessages } from './page-messages';

const PORTAL = join(__dirname, '../..');

/** Mọi file mã của Portal mà `entry` kéo theo. */
function reach(entry: string, seen = new Set<string>()): Set<string> {
  const file = [entry, `${entry}.tsx`, `${entry}.ts`].find((f) => /\.tsx?$/.test(f) && existsSync(f));
  if (!file || seen.has(file)) return seen;
  seen.add(file);
  for (const m of readFileSync(file, 'utf8').matchAll(/^(?:import|export)(?! type)[^;]*? from '(\.[^']+)'/gm)) reach(join(dirname(file), m[1]!), seen);
  return seen;
}

const LAZY = /^(builder|templates|home)(\.|$)/;
/** Nhóm chữ (hai cấp đầu, ví dụ `builder.preview`) mà các file dùng qua `useTranslations`. */
function used(entry: string): string[] {
  const out = new Set<string>();
  for (const file of reach(join(PORTAL, entry))) {
    const text = readFileSync(file, 'utf8');
    const found = [...text.matchAll(/const (\w+) = useTranslations\('([\w.]+)'\)/g)];
    for (const { 1: name, 2: ns, index } of found) {
      if (!LAZY.test(ns!)) continue;
      // Hai component trong một file có thể đặt cùng tên `t` cho hai nhóm chữ.
      const code = text.slice(index, found.find((x) => x.index > index && x[1] === name)?.index);
      if (ns!.includes('.')) out.add(ns!.split('.').slice(0, 2).join('.'));
      else {
        for (const [, key] of code.matchAll(new RegExp(`\\b${name}(?:\\.rich)?\\(\\s*['\`](\\w+)`, 'g'))) out.add(`${ns}.${key}`);
        // `t(điều kiện ? 'a' : 'b')`
        for (const [, a, b] of code.matchAll(new RegExp(`\\b${name}\\([^'\`()]*\\? '(\\w+)[^']*' : '(\\w+)`, 'g'))) out.add(`${ns}.${a}`).add(`${ns}.${b}`);
      }
    }
  }
  return [...out].sort();
}
const groups = (m: object) => Object.entries(m).flatMap(([ns, v]) => Object.keys(v as object).map((k) => `${ns}.${k}`));
const missing = (entry: string, given: object) => used(entry).filter((k) => !groups(given).includes(k));

describe('nạp chữ theo trang', () => {
  it('trang thường không phải tải chữ của Giao diện, Kho mẫu và trang chủ', () => {
    expect(Object.keys(baseMessages('en'))).toEqual(expect.arrayContaining(['common', 'shell']));
    expect(baseMessages('en')).not.toHaveProperty('builder');
    expect(baseMessages('en')).not.toHaveProperty('templates');
    expect(baseMessages('en')).not.toHaveProperty('home');
  });

  it('mỗi trang được nạp đủ nhóm chữ mà các component của nó dùng', () => {
    expect(used('features/builder/components/Builder.tsx')).toEqual(expect.arrayContaining(['builder.preview', 'builder.bar']));
    expect(used('features/overview/components/Overview.tsx')).toContain('builder.preview');
    expect(missing('app/trang-chu/page.tsx', homeMessages('en'))).toEqual([]);
    expect(missing('features/overview/components/Overview.tsx', overviewMessages('en'))).toEqual([]);
    expect(missing('features/builder/components/Builder.tsx', builderMessages('en'))).toEqual([]);
    expect(missing('features/templates/components/Gallery.tsx', templateMessages('en'))).toEqual([]);
    expect(missing('features/templates/components/UseTemplate.tsx', templateMessages('en'))).toEqual([]);
  });

  it('các trang còn lại không dùng tới các nhóm chữ này', () => {
    for (const entry of ['components/layout/Shell.tsx', 'features/auth/components/LoginForm.tsx']) {
      expect(used(entry)).toEqual([]);
    }
  });
});
