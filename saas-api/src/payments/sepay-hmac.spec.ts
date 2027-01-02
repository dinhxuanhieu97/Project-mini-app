import { captureSepayBody, signedMessage } from './sepay-hmac';

const rawBody = Buffer.from('{ "z": "\\u1ea1", "a":1 }');
const timestamp = '1700000000';
// Python hmac.digest, SHA-256, khóa "key".
const signature = 'sha256=760cb73d383079f80ad71cbc58e41a4d7cfb978076e918cbe9533df2df091da3';
const now = (delta = 0) => new Date((Number(timestamp) + delta) * 1000);
const check = (delta = 0, body = rawBody) => signedMessage({ timestamp, signature, rawBody: body }, now(delta));

it('kiểm đúng byte gốc, kể cả khoảng trắng và Unicode escape', () => {
  expect(check()('key')).toBe(true);
  const changed = Buffer.from(rawBody);
  changed[3] = 120;
  expect(check(0, changed)('key')).toBe(false);
  expect(check()('other')).toBe(false);
});
it.each([-300, -299, 299, 300])('nhận lệch %i giây', d => expect(check(d)('key')).toBe(true));
it.each([-301, 301])('từ chối lệch %i giây', d => expect(() => check(d)).toThrow());
it.each([undefined, 'abc', '17e8', '1700000000.0'])('từ chối timestamp %s', t => {
  expect(() => signedMessage({ timestamp: t, signature, rawBody }, now())).toThrow();
});
it.each(['', signature.slice(0, -1), signature + '0', signature.replace('a', 'A'), signature.replace('cb', 'CB'), signature.replace('cb', 'xx')])('từ chối sai định dạng %#', s => {
  expect(() => signedMessage({ timestamp, signature: s, rawBody }, now())).toThrow();
});
it('chỉ giữ byte JSON ở hai POST webhook SePay', () => {
  for (const path of ['/v1/public/webhooks/sepay', '/v1/public/webhooks/sepay-platform', '/v1/public/webhooks/momo', '/v1/public/webhooks/sepay/x']) {
    for (const method of ['POST', 'GET']) {
      const req = { path, method };
      captureSepayBody(req, {}, rawBody);
      expect('rawBody' in req).toBe(method === 'POST' && /sepay(-platform)?$/.test(path));
    }
  }
});
