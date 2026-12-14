/**
 * Tạo shop demo "Luna Spa" qua API đang chạy (pnpm dev:api) rồi xuất bản, để xem runtime local.
 * CHỈ dùng cho local: từ chối chạy nếu API không phải localhost.
 *
 * Tài khoản demo (giá trị test local, không dùng ở nơi khác):
 *   email:    demo@luna-spa.local
 *   mật khẩu: demo-local-only-123
 */
import type { AppConfigInput } from '@saas/schema';
import { seedCatalog, seedContent } from './seed-content';

const API = process.env.API_URL ?? 'http://localhost:4100';
const EMAIL = 'demo@luna-spa.local';
const PASSWORD = 'demo-local-only-123';
const RUNTIME_URL = process.env.RUNTIME_URL ?? 'http://localhost:5173';

if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(API)) {
  throw new Error(`seed-demo chỉ chạy với API local, không chạy với ${API}`);
}

/** Bố cục theo mẫu giao diện tham khảo: 9 khối, nền trang ửng hồng, màu thương hiệu #b71865. */
const DEMO_CONFIG: AppConfigInput = {
  schemaVersion: 1,
  theme: { primaryColor: '#b71865', radius: 16 },
  navigation: {
    items: [
      { page: 'home', label: 'Trang chủ' },
      { page: 'products', label: 'Sản phẩm' },
      { page: 'services', label: 'Dịch vụ' },
      { page: 'cart', label: 'Giỏ hàng' },
      { page: 'account', label: 'Cá nhân' },
    ],
  },
  pages: {
    home: {
      background: { kind: 'color', color: '#f6eff4' },
      blocks: [
        {
          id: 'header',
          type: 'header',
          variant: 'h1',
          props: { title: 'Luna Spa', subtitle: 'Đẹp hơn mỗi ngày', verified: true, searchPlaceholder: 'Tìm dịch vụ, liệu trình' },
        },
        { id: 'banner', type: 'banner', variant: '3:1', props: {} },
        {
          id: 'actions',
          type: 'quick_actions',
          variant: 'icon-circle',
          props: {
            columns: 4,
            items: [
              { label: 'Chăm sóc da', icon: 'sparkle', link: { kind: 'page', page: 'services' } },
              { label: 'Trị mụn', icon: 'drop', link: { kind: 'page', page: 'services' } },
              { label: 'Massage', icon: 'hand', link: { kind: 'page', page: 'services' } },
              { label: 'Gội dưỡng sinh', icon: 'leaf', link: { kind: 'page', page: 'services' } },
              { label: 'Triệt lông', icon: 'zap', link: { kind: 'page', page: 'services' } },
              { label: 'Tư vấn', icon: 'message', link: { kind: 'chat_oa' } },
              { label: 'Đặt lịch', icon: 'calendar', link: { kind: 'page', page: 'services' } },
              { label: 'Dịch vụ đã đặt', icon: 'clipboard', link: { kind: 'page', page: 'orders' } },
            ],
          },
        },
        { id: 'promos', type: 'promotion', variant: 'cards', props: { title: 'Ưu đãi hấp dẫn', limit: 5 } },
        {
          id: 'oa',
          type: 'cta_oa',
          variant: 'card',
          props: { title: 'Luna Spa', description: 'Nhận thông báo khuyến mãi mới nhất', buttonLabel: 'Quan tâm', action: 'follow' },
        },
        {
          id: 'services',
          type: 'service_grid',
          variant: 'grid-2',
          props: { title: 'Dịch vụ của chúng tôi', source: { kind: 'featured', limit: 4 } },
        },
        { id: 'member', type: 'membership', variant: 'card', props: {} },
        {
          id: 'benefits',
          type: 'benefits',
          variant: 'row',
          props: {
            items: [
              { title: 'Chính hãng', description: 'Cam kết chất lượng', icon: 'shield' },
              { title: 'Chuyên nghiệp', description: 'Chuyên môn cao', icon: 'award' },
              { title: 'Tận tâm', description: 'Sẵn sàng 24/7', icon: 'headset' },
            ],
          },
        },
        { id: 'news', type: 'news', variant: 'list', props: { title: 'Tin tức mới nhất', limit: 4 } },
      ],
    },
  },
};

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { status: res.status, json };
}

async function main() {
  let auth = await call('POST', '/v1/auth/login', { email: EMAIL, password: PASSWORD });
  if (auth.status === 401) {
    auth = await call('POST', '/v1/auth/register', { email: EMAIL, password: PASSWORD, name: 'Demo', shopName: 'Luna Spa' });
  }
  if (auth.status !== 200 && auth.status !== 201) throw new Error(`Đăng nhập/đăng ký lỗi ${auth.status}: ${JSON.stringify(auth.json)}`);

  const shop = auth.json.merchants[0] as { id: string; appId: string };
  const h = { authorization: `Bearer ${auth.json.accessToken}`, 'x-merchant-id': shop.id };

  await seedContent(API, h, call);
  await seedCatalog(API, h, call);
  // SEED_CONTENT_ONLY=1: chỉ thêm nội dung còn thiếu, không ghi đè giao diện đã sửa.
  if (process.env.SEED_CONTENT_ONLY === '1') {
    console.log(`Đã thêm nội dung còn thiếu. Mở runtime: ${RUNTIME_URL}/?merchantId=${shop.id}`);
    return;
  }

  const draft = await call('GET', `/v1/manage/apps/${shop.appId}/draft`, undefined, h);
  const saved = await call('PUT', `/v1/manage/apps/${shop.appId}/draft`, { revision: draft.json.revision, config: DEMO_CONFIG }, h);
  if (saved.status !== 200) throw new Error(`Lưu nháp lỗi ${saved.status}: ${JSON.stringify(saved.json)}`);
  const rel = await call('POST', `/v1/manage/apps/${shop.appId}/releases`, { revision: saved.json.revision }, h);
  if (rel.status !== 201) throw new Error(`Xuất bản lỗi ${rel.status}: ${JSON.stringify(rel.json)}`);

  console.log(`Đã xuất bản Luna Spa (bản ${rel.json.version}).`);
  console.log(`merchantId: ${shop.id}`);
  console.log(`Mở runtime: ${RUNTIME_URL}/?merchantId=${shop.id}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
