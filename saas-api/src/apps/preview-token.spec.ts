import { PREVIEW_TTL_SECONDS, signPreviewToken, verifyPreviewToken } from './preview-token';

const S = 'a-secret-that-is-long-enough-for-tests-1234';
const M = '11111111-1111-4111-8111-111111111111';
const A = '22222222-2222-4222-8222-222222222222';
const t0 = new Date('2026-12-06T00:00:00Z');

describe('token xem thử bản nháp', () => {
  it('đúng shop, chưa hết hạn thì trả appId', () => {
    const { token, expiresAt } = signPreviewToken(S, M, A, t0);
    expect(expiresAt.getTime() - t0.getTime()).toBe(PREVIEW_TTL_SECONDS * 1000);
    expect(verifyPreviewToken(S, token, M, new Date(t0.getTime() + 60_000))).toBe(A);
  });
  it('hết hạn, sai shop, sai khóa, bị sửa, rác đều bị từ chối', () => {
    const { token } = signPreviewToken(S, M, A, t0);
    expect(verifyPreviewToken(S, token, M, new Date(t0.getTime() + (PREVIEW_TTL_SECONDS + 1) * 1000))).toBeNull();
    expect(verifyPreviewToken(S, token, '33333333-3333-4333-8333-333333333333', t0)).toBeNull();
    expect(verifyPreviewToken(S + 'x', token, M, t0)).toBeNull();
    const [body, mac] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ m: M, a: A, e: 9_999_999_999 })).toString('base64url');
    expect(verifyPreviewToken(S, `${forged}.${mac}`, M, t0)).toBeNull();
    for (const bad of [undefined, 42, '', 'x', `${body}`, `${token}.z`, 'a'.repeat(500)]) expect(verifyPreviewToken(S, bad, M, t0)).toBeNull();
  });
});
