import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { routes } from './routes';

const app = join(__dirname, '..', 'app', '(vi)');

describe('sitemap', () => {
  it('không trùng và mọi đường dẫn đều có trang', () => {
    expect(new Set(routes).size).toBe(routes.length);
    const dynamicParent = (p: string) => join(app, p.split('/').slice(1, -1).join('/'), '[slug]', 'page.tsx');
    const missing = routes.filter((p) => p !== '/' && !existsSync(join(app, p, 'page.tsx')) && !existsSync(dynamicParent(p)));
    expect(missing).toEqual([]);
  });
});
