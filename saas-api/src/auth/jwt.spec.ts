import { signJwt, verifyJwt } from './jwt';
import { hashPassword, verifyPassword } from './password';

const SECRET = 'test-secret-at-least-32-characters-long';
const now = 1_800_000_000;

describe('jwt', () => {
  const claims = { sub: 'u1', sid: 's1', iat: now, exp: now + 900 };

  it('ký và xác minh', () => {
    expect(verifyJwt(signJwt(claims, SECRET), SECRET, now + 10)).toEqual(claims);
  });

  it('từ chối: hết hạn, sai khóa, sửa payload, đổi alg', () => {
    const t = signJwt(claims, SECRET);
    expect(verifyJwt(t, SECRET, now + 900)).toBeNull();
    expect(verifyJwt(t, 'other-secret-at-least-32-characters', now)).toBeNull();
    const [h, , s] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ ...claims, sub: 'admin' })).toString('base64url');
    expect(verifyJwt(`${h}.${forged}.${s}`, SECRET, now)).toBeNull();
    const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    expect(verifyJwt(`${none}.${t.split('.')[1]}.`, SECRET, now)).toBeNull();
    expect(verifyJwt('abc', SECRET, now)).toBeNull();
  });
});

describe('password', () => {
  it('băm và so khớp', async () => {
    const h = await hashPassword('mat-khau-dai-du-10');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('mat-khau-dai-du-10', h)).toBe(true);
    expect(await verifyPassword('sai-mat-khau-roi', h)).toBe(false);
    expect(await verifyPassword('x', 'rac')).toBe(false);
  });
});
