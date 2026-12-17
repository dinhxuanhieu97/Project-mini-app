import { createHash, createHmac, createPublicKey, verify, type JsonWebKey, type KeyObject } from 'node:crypto';

export const PROVIDERS = ['google', 'facebook'] as const;
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_NAME: Record<Provider, string> = { google: 'Google', facebook: 'Facebook' };

export interface OAuthCredentials {
  clientId: string;
  clientSecret: string;
}

export interface OAuthOptions {
  /** Nhà cung cấp không có khóa thì không bật (Portal ẩn nút). */
  providers: Partial<Record<Provider, OAuthCredentials>>;
  /** Địa chỉ Portal, dựng redirect URI. Không bao giờ lấy từ request. */
  portalUrl: string;
  fetchFn?: typeof fetch;
}

export interface ExternalProfile {
  /** Mã cố định của người dùng ở nhà cung cấp. */
  subject: string;
  email: string | null;
  /** Nhà cung cấp là nơi quản lý email này, đủ tin để coi là đã xác minh. */
  emailTrusted: boolean;
  name: string | null;
}

/** Nhà cung cấp trả lời sai, hoặc không gọi được. `message` chỉ để ghi log, không chứa mã hay token. */
export class OAuthProviderError extends Error {}

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const GOOGLE_JWKS = 'https://www.googleapis.com/oauth2/v3/certs';
const FACEBOOK_GRAPH = 'https://graph.facebook.com/v23.0';
const TIMEOUT_MS = 10_000;
const JWKS_TTL_MS = 3600_000;
/** Mã khóa lạ thì tải lại JWKS, nhưng không quá một lần mỗi phút. */
const JWKS_MIN_AGE_MS = 60_000;

export const redirectUri = (o: OAuthOptions, p: Provider) => `${o.portalUrl.replace(/\/+$/, '')}/api/auth/oauth/callback/${p}`;

export interface FlowSecrets {
  state: string;
  nonce: string;
  verifier: string;
}

export function authorizeUrl(o: OAuthOptions, p: Provider, s: FlowSecrets): string {
  const cred = o.providers[p]!;
  const common = { client_id: cred.clientId, redirect_uri: redirectUri(o, p), response_type: 'code', state: s.state };
  if (p === 'google') {
    const q = new URLSearchParams({
      ...common,
      scope: 'openid email profile',
      nonce: s.nonce,
      code_challenge: createHash('sha256').update(s.verifier).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  }
  return `https://www.facebook.com/v23.0/dialog/oauth?${new URLSearchParams({ ...common, scope: 'public_profile,email' })}`;
}

const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const email = (v: unknown): string | null => {
  const e = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
};

/** Đổi mã lấy danh tính. Bí mật ứng dụng chỉ đi từ API tới nhà cung cấp. */
export class OAuthClient {
  private jwks?: { at: number; keys: Map<string, KeyObject> };

  constructor(
    private readonly o: OAuthOptions,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async profile(p: Provider, code: string, s: FlowSecrets): Promise<ExternalProfile> {
    return p === 'google' ? this.google(code, s) : this.facebook(code);
  }

  private async google(code: string, s: FlowSecrets): Promise<ExternalProfile> {
    const cred = this.o.providers.google!;
    const t = await this.json('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: cred.clientId,
        client_secret: cred.clientSecret,
        redirect_uri: redirectUri(this.o, 'google'),
        code_verifier: s.verifier,
      }),
    });
    if (typeof t.id_token !== 'string') throw new OAuthProviderError('Google không trả id_token');
    const c = await this.verifyGoogle(t.id_token, cred.clientId, s.nonce);
    const mail = email(c.email);
    // Chỉ Gmail và Google Workspace (`hd`) là email do Google quản lý. Tài khoản Google dùng email nơi khác có thể đã đổi chủ.
    const trusted = !!mail && c.email_verified === true && (mail.endsWith('@gmail.com') || typeof c.hd === 'string');
    return { subject: c.sub as string, email: mail, emailTrusted: trusted, name: text(c.name, 120) };
  }

  private async verifyGoogle(token: string, audience: string, nonce: string): Promise<Record<string, unknown>> {
    const bad = (why: string) => new OAuthProviderError(`id_token không hợp lệ: ${why}`);
    const parts = token.split('.');
    if (parts.length !== 3) throw bad('định dạng');
    let header: Record<string, unknown>;
    let c: Record<string, unknown>;
    try {
      header = JSON.parse(Buffer.from(parts[0]!, 'base64url').toString('utf8'));
      c = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8'));
    } catch {
      throw bad('định dạng');
    }
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw bad('thuật toán');
    const key = await this.googleKey(header.kid);
    if (!key || !verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2]!, 'base64url'))) throw bad('chữ ký');
    const now = this.now().getTime() / 1000;
    if (!GOOGLE_ISSUERS.includes(c.iss as string)) throw bad('nơi phát hành');
    if (c.aud !== audience) throw bad('ứng dụng nhận');
    if (typeof c.exp !== 'number' || c.exp <= now - 60) throw bad('hết hạn');
    if (typeof c.iat !== 'number' || c.iat > now + 300) throw bad('thời điểm phát hành');
    if (c.nonce !== nonce) throw bad('nonce');
    if (typeof c.sub !== 'string' || !c.sub || c.sub.length > 255) throw bad('sub');
    return c;
  }

  private async googleKey(kid: string): Promise<KeyObject | undefined> {
    const age = this.jwks ? Date.now() - this.jwks.at : Infinity;
    if (age > JWKS_TTL_MS || (!this.jwks!.keys.has(kid) && age > JWKS_MIN_AGE_MS)) {
      const r = await this.json(GOOGLE_JWKS);
      const keys = new Map<string, KeyObject>();
      for (const k of Array.isArray(r.keys) ? (r.keys as (JsonWebKey & { kid?: string })[]) : []) {
        if (k.kid && k.kty === 'RSA') keys.set(k.kid, createPublicKey({ key: k, format: 'jwk' }));
      }
      this.jwks = { at: Date.now(), keys };
    }
    return this.jwks!.keys.get(kid);
  }

  private async facebook(code: string): Promise<ExternalProfile> {
    const cred = this.o.providers.facebook!;
    const t = await this.json(`${FACEBOOK_GRAPH}/oauth/access_token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: cred.clientId, client_secret: cred.clientSecret, redirect_uri: redirectUri(this.o, 'facebook'), code }),
    });
    if (typeof t.access_token !== 'string') throw new OAuthProviderError('Facebook không trả access_token');
    const proof = createHmac('sha256', cred.clientSecret).update(t.access_token).digest('hex');
    const me = await this.json(`${FACEBOOK_GRAPH}/me?${new URLSearchParams({ fields: 'id,name,email', appsecret_proof: proof })}`, {
      headers: { authorization: `Bearer ${t.access_token}` },
    });
    if (typeof me.id !== 'string' || !/^\d{1,40}$/.test(me.id)) throw new OAuthProviderError('Facebook không trả id');
    // Facebook không cam kết người dùng còn giữ hộp thư: không bao giờ coi email là đã xác minh.
    return { subject: me.id, email: email(me.email), emailTrusted: false, name: text(me.name, 120) };
  }

  private async json(url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
    const host = new URL(url).host;
    let res: Response;
    try {
      res = await (this.o.fetchFn ?? fetch)(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new OAuthProviderError(`Không gọi được ${host}`);
    }
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !body || typeof body !== 'object') {
      // Google trả `error` là chuỗi, Facebook trả đối tượng có `type`, `code`. Không ghi cả thân phản hồi.
      const e = body?.error as string | { type?: string; code?: number } | undefined;
      throw new OAuthProviderError(`${host} trả ${res.status} ${typeof e === 'string' ? e : `${e?.type ?? ''} ${e?.code ?? ''}`}`.trim());
    }
    return body;
  }
}
