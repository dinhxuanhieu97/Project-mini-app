import { checkPortalEnv } from './env-check';

describe('checkPortalEnv', () => {
  it('local không kiểm', () => expect(checkPortalEnv({})).toEqual([]));

  it('production: đủ biến thì không lỗi; API_URL nội bộ được dùng http', () => {
    expect(checkPortalEnv({ NODE_ENV: 'production', API_URL: 'http://api:4100', PUBLIC_API_URL: 'https://api.example.vn', RUNTIME_URL: 'https://app.example.vn' })).toEqual([]);
  });

  it('production: báo thiếu và sai', () => {
    expect(checkPortalEnv({ NODE_ENV: 'production', PUBLIC_API_URL: 'http://api.example.vn', RUNTIME_URL: 'x' })).toEqual([
      'Thiếu biến môi trường API_URL',
      'PUBLIC_API_URL phải dùng https://',
      'RUNTIME_URL không phải URL hợp lệ',
    ]);
  });
});
