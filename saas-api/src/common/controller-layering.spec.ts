import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/** S103: controller chỉ nhận input → gọi service → trả kết quả; truy vấn DB nằm trong service (ARCHITECTURE_TEMPLATE.md). */
const SRC = join(__dirname, '..');

function controllers(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return controllers(p);
    return name.endsWith('.controller.ts') ? [p] : [];
  });
}

describe('phân lớp controller/service', () => {
  const files = controllers(SRC);

  it('tìm thấy các controller', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it('không controller nào dùng DbService trực tiếp', () => {
    const offenders = files.filter((f) => /\bDbService\b/.test(readFileSync(f, 'utf8'))).map((f) => relative(SRC, f));
    expect(offenders).toEqual([]);
  });
});

it('chỉ module platform được dùng withPlatform', () => {
  const scan = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return scan(p);
    return name.endsWith('.ts') && !name.endsWith('.spec.ts') && /\bwithPlatform\b/.test(readFileSync(p, 'utf8')) ? [relative(SRC, p)] : [];
  });
  const callers = scan(SRC).filter((p) => p !== 'db/db.service.ts');
  expect(callers.length).toBeGreaterThan(0);
  expect(callers.filter((p) => !p.startsWith('platform/'))).toEqual([]);
});
