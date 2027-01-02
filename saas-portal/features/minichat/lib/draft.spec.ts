import { api, ApiFail } from '../../../lib/client';
import { loadMiniChat, saveMiniChat, type ChatDraft } from './draft';
import { AppConfig, defaultAppConfig } from '@saas/schema';

jest.mock('../../../lib/client', () => ({ ...jest.requireActual('../../../lib/client'), api: jest.fn() }));
const call = jest.mocked(api);
const shop = { id: 'shop-a', appId: 'app-a' };
const draft = (): ChatDraft => ({ revision: 7, config: AppConfig.parse(defaultAppConfig('Cửa hàng')) });
beforeEach(() => call.mockReset());
it('đọc bản nháp và OA của đúng shop', async () => {
  call.mockResolvedValueOnce(draft()).mockResolvedValueOnce({ zaloOaId: '123456789' });
  const loaded = await loadMiniChat(shop);
  expect(loaded.profile.zaloOaId).toBe('123456789');
  expect(call).toHaveBeenCalledWith('/api/proxy/manage/apps/app-a/draft', { merchantId: 'shop-a' });
  expect(call).toHaveBeenCalledWith('/api/proxy/manage/profile', { merchantId: 'shop-a' });
});
it('chỉ đổi miniChat, gửi revision, không xuất bản', async () => {
  const d = draft();
  call.mockResolvedValueOnce({ ...d, revision: 8 });
  await saveMiniChat(shop, d, true);
  expect(call).toHaveBeenCalledTimes(1);
  expect(call).toHaveBeenCalledWith('/api/proxy/manage/apps/app-a/draft', {
    merchantId: 'shop-a', method: 'PUT', json: { revision: 7, config: { ...d.config, features: { ...d.config.features, miniChat: true } } },
  });
  expect(d.config.features.miniChat).toBe(false);
});
it('xung đột không ghi đè, tải lại bản mới và trả trạng thái xung đột', async () => {
  call.mockRejectedValueOnce(new ApiFail(409, 'REVISION_CONFLICT', 'conflict')).mockResolvedValueOnce({ ...draft(), revision: 9 });
  expect(await saveMiniChat(shop, draft(), true)).toMatchObject({ conflict: true, draft: { revision: 9 } });
  expect(call).toHaveBeenLastCalledWith('/api/proxy/manage/apps/app-a/draft', { merchantId: 'shop-a' });
});
it('lỗi lưu thông thường được báo để thử lại', async () => {
  call.mockRejectedValueOnce(new Error('offline'));
  await expect(saveMiniChat(shop, draft(), true)).rejects.toThrow('offline');
  expect(call).toHaveBeenCalledTimes(1);
});
