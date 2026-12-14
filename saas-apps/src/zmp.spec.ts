import { callShopPhone, chatOA, followOA, isInZalo, oaMessage, setSdkLoader, type ZaloSdk } from './zmp';

/** S16, S100: cầu nối Zalo gọi đúng API của zmp-sdk, cần mã OA, chỉ tải SDK khi ở trong Zalo. */
describe('cầu nối Zalo (zmp-sdk)', () => {
  const ZALO = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Zalo android/12345 ZaloTheme/light';
  const CHROME = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
  const OA = '1234567890123456789';
  let sdk: { followOA: jest.Mock; openChat: jest.Mock };
  let loads: number;

  beforeEach(() => {
    sdk = { followOA: jest.fn().mockResolvedValue(undefined), openChat: jest.fn().mockResolvedValue(undefined) };
    loads = 0;
    setSdkLoader(async () => {
      loads += 1;
      return sdk as unknown as ZaloSdk;
    });
  });

  it('nhận ra Zalo qua user agent', () => {
    expect(isInZalo(ZALO)).toBe(true);
    expect(isInZalo(CHROME)).toBe(false);
    expect(isInZalo('')).toBe(false);
  });

  it('ngoài Zalo: không tải SDK, trả not_in_zalo', async () => {
    expect(await followOA(OA, CHROME)).toEqual({ ok: false, reason: 'not_in_zalo' });
    expect(await chatOA(OA, CHROME)).toEqual({ ok: false, reason: 'not_in_zalo' });
    expect(loads).toBe(0);
  });

  it('trong Zalo mà shop chưa có mã OA (hoặc sai dạng): trả no_oa, không gọi SDK', async () => {
    for (const id of [undefined, '', '  ', 'abc', '12']) expect(await followOA(id, ZALO)).toEqual({ ok: false, reason: 'no_oa' });
    expect(loads).toBe(0);
  });

  it('trong Zalo có mã OA: gọi followOA({ id }) và openChat({ type: "oa", id })', async () => {
    expect(await followOA(` ${OA} `, ZALO)).toEqual({ ok: true });
    expect(sdk.followOA).toHaveBeenCalledWith({ id: OA });
    expect(await chatOA(OA, ZALO)).toEqual({ ok: true });
    expect(sdk.openChat).toHaveBeenCalledWith({ type: 'oa', id: OA });
  });

  it('SDK báo lỗi hoặc tải SDK lỗi: trả sdk_error, không ném ra ngoài', async () => {
    sdk.followOA.mockRejectedValue(new Error('user rejected'));
    expect(await followOA(OA, ZALO)).toEqual({ ok: false, reason: 'sdk_error', detail: 'user rejected' });
    setSdkLoader(() => Promise.reject(new Error('không tải được')));
    expect(await chatOA(OA, ZALO)).toEqual({ ok: false, reason: 'sdk_error', detail: 'không tải được' });
  });

  it('câu báo theo đúng lý do; trong Zalo không còn nói "Trong Zalo, nút này…"', () => {
    expect(oaMessage('chat_oa', { ok: true })).toBeNull();
    expect(oaMessage('follow_oa', { ok: false, reason: 'not_in_zalo' })).toContain('Mở Mini App trong Zalo');
    expect(oaMessage('chat_oa', { ok: false, reason: 'no_oa' })).toContain('chưa kết nối Zalo OA');
    expect(oaMessage('follow_oa', { ok: false, reason: 'sdk_error' })).toContain('thử lại');
  });
});

describe('gọi điện cho cửa hàng', () => {
  it('dùng số hồ sơ trong Zalo trên điện thoại', async () => {
    const openPhone = jest.fn().mockResolvedValue(undefined);
    setSdkLoader(async () => ({ openPhone, followOA: jest.fn(), openChat: jest.fn() }));
    const dial = jest.fn();
    expect(await callShopPhone('+84 901.234-567', dial, 'Android Zalo')).toBeNull();
    expect(openPhone).toHaveBeenCalledWith({ phoneNumber: '+84901234567' });
    expect(dial).not.toHaveBeenCalled();
  });

  it('dùng tel ngoài Zalo và báo khi thiếu số', async () => {
    const dial = jest.fn();
    expect(await callShopPhone(undefined, dial, 'Chrome')).toBe('Cửa hàng chưa có số điện thoại');
    expect(dial).not.toHaveBeenCalled();
    expect(await callShopPhone('0901 234 567', dial, 'Chrome')).toBeNull();
    expect(dial).toHaveBeenCalledWith('tel:0901234567');
  });
});
