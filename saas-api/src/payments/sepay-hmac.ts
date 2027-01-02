import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { ApiError } from '../common/errors';

type Raw = { rawBody?: Buffer };
export function captureSepayBody(req: Pick<Request, 'path' | 'method'> & Raw, _res: unknown, buf: Buffer) {
  if (req.method === 'POST' && /^\/v1\/public\/webhooks\/sepay(?:-platform)?\/?$/i.test(req.path)) req.rawBody = buf;
}

export function sepayAuth(req: Request & Raw) {
  return {
    authorization: req.get('authorization'),
    signature: req.get('x-sepay-signature'),
    timestamp: req.get('x-sepay-timestamp'),
    rawBody: req.rawBody,
  };
}
export type SepayAuth = ReturnType<typeof sepayAuth>;

export class WebhookDenied extends ApiError {
  constructor(readonly reason: 'BAD_KEY' | 'NEED_NEW_KEY' = 'BAD_KEY') {
    super(401, 'UNAUTHENTICATED', 'Webhook không hợp lệ');
  }
}

export function signedMessage({ signature, timestamp, rawBody }: Omit<SepayAuth, 'authorization'>, now: Date) {
  if (!rawBody || !timestamp || !/^\d+$/.test(timestamp) || Math.abs(Math.floor(now.getTime() / 1000) - Number(timestamp)) > 300
    || !signature || !/^sha256=[0-9a-f]{64}$/.test(signature)) throw new WebhookDenied();
  const given = Buffer.from(signature.slice(7), 'hex');
  return (key: string) => timingSafeEqual(given, createHmac('sha256', key).update(timestamp + '.').update(rawBody).digest());
}
