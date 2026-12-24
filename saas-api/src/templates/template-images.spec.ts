import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { TEMPLATES, templateContent } from './catalog';

const DIR = join(__dirname, 'images');
const sources = JSON.parse(readFileSync(join(DIR, 'webp-sources.json'), 'utf8')) as Record<string, string>;

describe('ảnh WebP của mẫu (S460)', () => {
  // Đỏ thì chạy `saas-api/scripts/template-webp.sh`.
  it.each(TEMPLATES.map((t) => [t.slug, t] as const))('%s: ảnh nào cũng có bản WebP nhẹ hơn, tạo từ đúng ảnh gốc đang dùng', (slug, t) => {
    const hashes = (sources[slug] ?? '').split(' ');
    for (const { image } of templateContent(t)) {
      const jpg = join(DIR, slug, `${image}.jpg`);
      const webp = join(DIR, slug, `${image}.webp`);
      expect(existsSync(webp)).toBe(true);
      expect(statSync(webp).size).toBeLessThan(statSync(jpg).size);
      expect(hashes[image]).toBe(createHash('sha256').update(readFileSync(jpg)).digest('hex').slice(0, 12));
    }
  });
});
