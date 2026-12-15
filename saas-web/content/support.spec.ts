import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FAQ_GROUPS, faq } from './faq';
import { GUIDE_GROUPS, guides } from './guides';
import { matches } from './search';

const root = join(__dirname, '..', '..');

describe('trang Hỗ trợ', () => {
  it('văn bản pháp lý trùng với bản của Portal và Mini App', () => {
    const read = (p: string) => readFileSync(join(root, p), 'utf8');
    expect(read('saas-web/content/legal.ts')).toBe(read('saas-shared/schema/src/legal.ts'));
  });

  it('bài hướng dẫn không trùng đường dẫn, nhóm nào cũng có bài', () => {
    expect(new Set(guides.map((g) => g.slug)).size).toBe(guides.length);
    for (const g of GUIDE_GROUPS) expect(guides.some((x) => x.group === g)).toBe(true);
    for (const g of FAQ_GROUPS) expect(faq.some((x) => x.group === g)).toBe(true);
  });

  it('ảnh trong bài đều có file', () => {
    const files = guides.flatMap(({ shot }) => (shot?.kind === 'screen' ? [`${shot.name}-wide.jpg`, `${shot.name}-narrow.jpg`] : []));
    expect(files.filter((f) => !existsSync(join(root, 'saas-web/public/shots', f)))).toEqual([]);
  });

  it('dấu ** luôn đi thành cặp', () => {
    expect(JSON.stringify(guides).split('**').length % 2).toBe(1);
    for (const g of guides) for (const p of g.parts) for (const t of [p.text ?? '', ...(p.steps ?? []), ...(p.points ?? [])]) expect(t.split('**').length % 2).toBe(1);
  });

  it('tìm không cần gõ dấu', () => {
    expect(matches('don hang', 'Xử lý đơn hàng')).toBe(true);
    expect(matches('Đặt LỊCH', 'nhan dat lich hen')).toBe(true);
    expect(matches('đơn spa', 'Xử lý đơn hàng')).toBe(false);
    expect(matches('', 'gì cũng được')).toBe(true);
  });
});
