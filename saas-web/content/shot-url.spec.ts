import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const sources = ['app', 'components', 'content'].flatMap((dir) =>
  (readdirSync(join(root, dir), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.spec.ts')).map((f) => join(dir, f)),
);

describe('đường dẫn ảnh chụp (S360)', () => {
  it('chỉ shot-url.ts ghép đường dẫn /shots/, để ảnh nào cũng có mã phiên bản', () => {
    const direct = sources.filter((f) => f !== join('content', 'shot-url.ts') && /['"`]\/shots\//.test(readFileSync(join(root, f), 'utf8')));
    expect(direct).toEqual([]);
  });
});
