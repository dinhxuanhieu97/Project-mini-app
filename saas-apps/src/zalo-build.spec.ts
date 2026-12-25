import { checkZaloEnv, checkZaloFiles } from '../zalo-build';

const api = 'https://api.example.vn';
const shop = '0190a5f2-1111-7000-8000-000000000001';
const paths = ['assets/index.css', 'assets/index.module.js'];
const files = new Map<string, string | Uint8Array>([
  [paths[0]!, 'url(./font.woff2)'],
  [paths[1]!, 'import("./sdk.hash.module.js")'],
]);

describe('gói Zalo', () => {
  it('chấp nhận HTTPS, UUID và tài nguyên tương đối', () => {
    checkZaloEnv(api, shop);
    checkZaloFiles(paths, files);
  });

  it.each([undefined, '', 'http://api.example.vn', 'https://', 'https:api.example.vn'])('chặn API sai hoặc thiếu (%s)', (url) => {
    expect(() => checkZaloEnv(url, shop)).toThrow('VITE_API_URL');
  });

  it.each([undefined, '', 'abc', shop + '&extra=1'])('chặn mã shop sai hoặc thiếu (%s)', (id) => {
    expect(() => checkZaloEnv(api, id)).toThrow('VITE_MERCHANT_ID');
  });

  it.each(paths)('chặn khi thiếu %s trong gói', (path) => {
    const incomplete = new Map(files);
    incomplete.delete(path);
    expect(() => checkZaloFiles(paths, incomplete)).toThrow(path);
  });

  it.each(['url(/assets/x)', 'import("/assets/sdk.js")'])('chặn đường dẫn tuyệt đối cả ngoài danh sách (%s)', (source) => {
    expect(() => checkZaloFiles(paths, new Map(files).set('assets/extra.js', source))).toThrow('/assets');
  });

  it('tính giới hạn theo byte cả với tệp nhị phân', () => {
    expect(() => checkZaloFiles(paths, new Map(files).set('font', new Uint8Array(3_145_729)))).toThrow('3 MB');
    expect(() => checkZaloFiles(paths, new Map(files).set('text', 'đ'.repeat(1_600_000)))).toThrow('3 MB');
  });
});
