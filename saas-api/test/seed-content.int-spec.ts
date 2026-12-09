import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AddressInfo } from 'node:net';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { sniffImage } from '../src/content/media.service';
import { seedCatalog, seedContent } from '../scripts/seed-content';
import { createTestApp, registerShop, resetDb, TEST_PUBLIC_URL } from './helpers';

describe('Dữ liệu shop demo', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let url: string;

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0);
    url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    http = request(app.getHttpServer());
  });
  beforeEach(resetDb);
  afterAll(async () => {
    await app.close();
  });

  it('dịch vụ, banner, ưu đãi, tin có ảnh chụp; chạy lại không nhân đôi', async () => {
    const { h } = await registerShop(http);
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const r = await fetch(url + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, json: (await r.json()) as any };
    };
    for (let run = 0; run < 2; run++) {
      await seedContent(url, h, call);
      await seedCatalog(url, h, call);
    }
    for (const [kind, count] of [['banner', 3], ['service', 4], ['promotion', 3], ['post', 3], ['category', 6], ['product', 6]] as const) {
      const items = (await http.get(`/v1/manage/content/${kind}`).set(h).expect(200)).body as { imageUrl: string }[];
      expect(items).toHaveLength(count);
      for (const item of items) {
        const file = await http.get(item.imageUrl.replace(TEST_PUBLIC_URL, '')).expect(200);
        expect(file.headers['content-type']).toBe('image/jpeg');
        expect(sniffImage(file.body as Buffer)).toBe('image/jpeg');
      }
    }
  });

  it('ảnh mỹ phẩm có ghi nguồn Pexels và đủ file', () => {
    const dir = join(__dirname, '../scripts/demo-photos');
    const credits = JSON.parse(readFileSync(join(dir, 'credits.json'), 'utf8')) as { images: { file: string; source: string }[] };
    expect(credits.images).toHaveLength(8);
    for (const c of credits.images) {
      expect(c.source).toMatch(/^https:\/\/www\.pexels\.com\/photo\//);
      expect(existsSync(join(dir, c.file))).toBe(true);
      expect(sniffImage(readFileSync(join(dir, c.file)))).toBe('image/jpeg');
    }
  });
});
