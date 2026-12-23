// Phục vụ bản xuất tĩnh `out/` giống nginx (try_files $uri $uri.html $uri/index.html), chỉ dùng khi test.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../out', import.meta.url));
if (!existsSync(join(root, 'index.html'))) throw new Error('Chưa có out/: chạy `pnpm --filter web build` trước.');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain' };
const isFile = (file) => existsSync(file) && statSync(file).isFile();

createServer((req, res) => {
  const path = join(root, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  const file = [path, `${path}.html`, join(path, 'index.html')].find(isFile);
  res.writeHead(file ? 200 : 404, { 'content-type': types[extname(file ?? '')] ?? 'application/octet-stream' });
  if (file) createReadStream(file).pipe(res);
  else res.end('404');
}).listen(Number(process.env.E2E_PORT || 4310), '127.0.0.1');
