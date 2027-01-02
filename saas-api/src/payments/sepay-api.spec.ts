import { Logger } from '@nestjs/common';
import { SepayApi, vnTime } from './sepay-api';

const at = new Date('2026-02-18T02:35:12Z');
const row = { id: '629bfb0a-52f5-4706-86f2-35cd3257de93', account_number: '123456', transaction_date: '2026-02-18 09:35:12',
  va: 'VA001', amount_in: '1000.00', transfer_type: 'in', transaction_content: 'private', reference_number: 'ref', code: null };
const page = (data: unknown[]) => Response.json({ status: 'success', data, meta: { pagination: { current_page: 1, last_page: 1, has_more: false } } });

it('đổi giờ Việt Nam, bỏ riêng dòng lỗi và chỉ ghi tên trường', async () => {
  const log = jest.spyOn(Logger, 'warn').mockImplementation(() => {});
  const send = jest.fn(async () => page([{ ...row, amount_in: 'bad' }, row]));
  const api = new SepayApi(send, () => at);
  expect(vnTime(at)).toBe(row.transaction_date);
  expect(await api.transactions('secret', at, at, 1)).toMatchObject({ kind: 'ok', rows: [{ transactionAt: at, amount: 1000, subAccount: 'VA001' }] });
  expect(send).toHaveBeenCalledWith(expect.stringContaining('transfer_type=in'), expect.objectContaining({ redirect: 'error', headers: { Authorization: 'Bearer secret' } }));
  expect(JSON.stringify(log.mock.calls)).toContain('amount_in');
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/private|secret|123456/);
  log.mockRestore();
});
it.each([[401,'BAD_TOKEN'],[403,'IP_BLOCKED'],[500,'UNREACHABLE'],[429,'RATE_LIMITED']] as const)('phân loại %i', async (status, kind) => {
  const api = new SepayApi(async () => new Response(null, { status, headers: { 'Retry-After': '120' } }), () => at);
  expect((await api.accounts('secret', 1)).kind).toBe(kind);
  if (status === 429) expect(api.blockedUntil).toBe(+at + 120000);
});

it('xếp hàng chung và không gọi tiếp trong thời gian Retry-After', async () => {
  const starts: number[] = [];
  const send = jest.fn(async () => {
    starts.push(performance.now());
    return starts.length === 1 ? page([]) : new Response(null, { status: 429, headers: { 'Retry-After': '60' } });
  });
  const api = new SepayApi(send, () => at);
  await Promise.all([api.accounts('a', 1), api.accounts('b', 1), api.accounts('c', 1)]);
  expect(starts).toHaveLength(2);
  expect(starts[1]! - starts[0]!).toBeGreaterThanOrEqual(399);
});

it('lỗi mạng và trang hỏng không làm lộ phản hồi', async () => {
  for (const send of [async () => { throw Error('secret'); }, async () => Response.json({ data: 'secret' })])
    expect(await new SepayApi(send).accounts('secret', 1)).toEqual({ kind: 'UNREACHABLE' });
});

it('production bỏ qua địa chỉ thử, không theo chuyển hướng và đặt hạn 10 giây', async () => {
  const env = process.env;
  const timeout = jest.spyOn(AbortSignal, 'timeout');
  try {
    process.env = { ...env, NODE_ENV: 'production', SEPAY_API_URL: 'https://test.invalid' };
    const send = jest.fn(async () => new Response(null, { status: 302 }));
    expect(await new SepayApi(send).accounts('secret', 1)).toEqual({ kind: 'UNREACHABLE' });
    expect(send).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/userapi\.sepay\.vn\/v2\/bank-accounts\?/), expect.objectContaining({ redirect: 'error' }));
    expect(timeout).toHaveBeenCalledWith(10000);
  } finally { process.env = env; timeout.mockRestore(); }
});
