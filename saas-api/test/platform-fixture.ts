import type request from 'supertest';
import { setPlatformAdmin } from '../scripts/platform-admin';
import { totpNow } from '../src/auth/totp';
import { TEST_DB_ADMIN_URL, registerShop, type Shop } from './helpers';

export async function enableOtp(http: ReturnType<typeof request>, shop: Shop, now = new Date()): Promise<string[]> {
  const setup = await http.post('/v1/auth/2fa/setup').set(shop.h).expect(200);
  const code = totpNow(setup.body.secret, Math.floor(now.getTime() / 1000));
  return (await http.post('/v1/auth/2fa/enable').set(shop.h).send({ password: shop.password, code }).expect(200)).body.recoveryCodes;
}

export async function operator(http: ReturnType<typeof request>, role = 'ADMIN', email = 'ops@example.com', now = new Date()) {
  const shop = await registerShop(http, 'Nền tảng', email);
  const codes = await enableOtp(http, shop, now);
  await setPlatformAdmin(TEST_DB_ADMIN_URL, email, true, role);
  const { body } = await http.post('/v1/platform/auth/login').send({ email, password: shop.password, otp: codes.shift() }).expect(200);
  return { ...shop, portal: shop.h, h: { authorization: 'Bearer ' + body.accessToken }, codes, refreshToken: body.refreshToken };
}
