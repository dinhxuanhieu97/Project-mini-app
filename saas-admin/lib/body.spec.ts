import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readBody, readText } from './body';

/** Thân gửi từng khúc, không có `content-length`; đếm số khúc đã bị đọc. */
function chunked(chunks: number, size: number) {
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent === chunks) return c.close();
      sent++;
      c.enqueue(new Uint8Array(size).fill(97));
    },
  });
  const req = new Request('http://portal.test/api', { method: 'POST', body, duplex: 'half' } as RequestInit);
  return { req, sent: () => sent };
}

describe('readBody', () => {
  it('đọc đủ thân trong mức, giữ nguyên từng byte', async () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    const req = new Request('http://portal.test/api', { method: 'POST', body: bytes });
    expect(new Uint8Array((await readBody(req, 256))!)).toEqual(bytes);
    expect(await readText(new Request('http://portal.test/api', { method: 'POST', body: '{"tên":"Phở"}' }), 100)).toBe(
      '{"tên":"Phở"}',
    );
  });

  it('không có thân thì trả rỗng', async () => {
    expect((await readBody(new Request('http://portal.test/api', { method: 'POST' }), 10))!.byteLength).toBe(0);
  });

  it('content-length quá mức thì từ chối, chưa đọc gì', async () => {
    const { req } = chunked(1, 1);
    const r = new Request(req, { headers: { 'content-length': '11' } });
    expect(await readBody(r, 10)).toBeNull();
    expect(r.bodyUsed).toBe(false);
  });

  it('gửi từng khúc vượt mức thì dừng, không đọc hết', async () => {
    const { req, sent } = chunked(1000, 1024);
    expect(await readBody(req, 4096)).toBeNull();
    expect(sent()).toBeLessThan(10);
  });
});

it('không route nào đọc thân mà không giới hạn', () => {
  const dir = join(__dirname, '../app/api');
  const routes = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
  expect(routes.length).toBeGreaterThan(1);
  for (const f of routes)
    expect([f, readFileSync(join(dir, f), 'utf8').match(/req\.(text|json|arrayBuffer|formData|blob)\(/)]).toEqual([f, null]);
});
