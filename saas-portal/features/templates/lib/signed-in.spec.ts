import { fetchSignedIn } from './signed-in';

/** Phản hồi giả có theo dõi việc đọc thân. */
function reply(status: number) {
  const text = jest.fn(async () => '{}');
  return { res: { ok: status >= 200 && status < 300, status, text } as unknown as Response, text };
}

describe('fetchSignedIn', () => {
  it('trả true khi đã đăng nhập (200)', async () => {
    const { res } = reply(200);
    expect(await fetchSignedIn(jest.fn(async () => res))).toBe(true);
  });

  it('trả false khi chưa đăng nhập (401)', async () => {
    const { res } = reply(401);
    expect(await fetchSignedIn(jest.fn(async () => res))).toBe(false);
  });

  it('trả false khi mạng lỗi, không ném lỗi', async () => {
    expect(await fetchSignedIn(jest.fn(async () => Promise.reject(new Error('mạng'))))).toBe(false);
  });

  it('đọc hết thân phản hồi để trình duyệt coi yêu cầu đã xong', async () => {
    const { res, text } = reply(401);
    await fetchSignedIn(jest.fn(async () => res));
    expect(text).toHaveBeenCalledTimes(1);
  });

  it('nhiều nơi hỏi cùng lúc chỉ gọi mạng một lần', async () => {
    const { res } = reply(200);
    const fetchFn = jest.fn(async () => res);
    const [a, b, c] = await Promise.all([fetchSignedIn(fetchFn), fetchSignedIn(fetchFn), fetchSignedIn(fetchFn)]);
    expect([a, b, c]).toEqual([true, true, true]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('lần hỏi sau khi xong thì gọi lại, không giữ kết quả cũ', async () => {
    const first = reply(401);
    const second = reply(200);
    const fetchFn = jest.fn().mockResolvedValueOnce(first.res).mockResolvedValueOnce(second.res);
    expect(await fetchSignedIn(fetchFn)).toBe(false);
    expect(await fetchSignedIn(fetchFn)).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
