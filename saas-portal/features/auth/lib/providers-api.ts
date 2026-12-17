import { API_URL } from '../../../lib/server';
import { isProvider, type Provider } from './oauth';

/** Các nút đăng nhập đã bật ở API. Không hỏi được thì coi như chưa bật: đăng nhập bằng mật khẩu vẫn dùng được. */
export async function fetchProviders(): Promise<Provider[]> {
  try {
    const r = await fetch(`${API_URL}/v1/auth/oauth/providers`, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    const body = r.ok ? ((await r.json()) as { providers?: unknown[] }) : {};
    return (body.providers ?? []).filter(isProvider);
  } catch {
    return [];
  }
}
