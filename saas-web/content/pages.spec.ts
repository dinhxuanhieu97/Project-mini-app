import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homeNav, nav } from './nav';
import { landings } from './pages';

const app = join(__dirname, '..', 'app', '(vi)');
const shots = join(__dirname, '..', 'public', 'shots');

describe('trang giới thiệu', () => {
  it('đường dẫn không trùng', () => {
    expect(new Set(landings.map((l) => l.path)).size).toBe(landings.length);
  });

  it('mọi ảnh đều có trong public/shots', () => {
    const files = landings.flatMap(({ shot }) => (shot.kind === 'phone' ? [`phone-${shot.name}.webp`] : [`${shot.name}-wide.jpg`, `${shot.name}-narrow.jpg`]));
    expect(files.filter((f) => !existsSync(join(shots, f)))).toEqual([]);
  });

  it('mục menu nội bộ đều trỏ tới trang có thật', () => {
    const routes = new Set(landings.map((l) => l.path));
    const hrefs = [...homeNav, ...nav].flatMap((n) => ('links' in n ? n.links : [n])).map((l) => l.href).filter((h) => h.startsWith('/'));
    const missing = hrefs.filter((h) => !routes.has(h) && !existsSync(join(app, h.split('#')[0]!, 'page.tsx')));
    expect(missing).toEqual([]);
  });
});
