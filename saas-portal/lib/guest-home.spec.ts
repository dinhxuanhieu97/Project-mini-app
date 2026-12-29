import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SIGNED_COOKIE } from './guest-home';

describe('trang gốc của Portal (S571)', () => {
  const config = readFileSync(join(__dirname, '../next.config.mjs'), 'utf8');

  it('khách không có dấu đăng nhập được đưa sang trang chủ, đúng tên cookie mà máy chủ ghi', () => {
    expect(config).toContain(`{ source: '/', missing: [{ type: 'cookie', key: '${SIGNED_COOKIE}' }], destination: '/trang-chu' }`);
  });

  it('không đổi trang trong middleware: bản standalone sẽ chuyển hướng vòng tròn', () => {
    expect(readFileSync(join(__dirname, '../middleware.ts'), 'utf8')).not.toContain('NextResponse.rewrite');
  });
});
