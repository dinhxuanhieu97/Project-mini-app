'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import type { Me } from './rules';
export const Portal = createContext('');
export const Session = createContext<{ me: Me; done: (message: string) => void } | null>(null);
export const useSession = () => useContext(Session)!;
export class RequestError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}
export async function api<T>(path: string, body?: object, method = body ? 'POST' : 'GET'): Promise<T> {
  const auth = path.startsWith('auth/');
  const url = auth ? '/api/' + path : '/api/proxy/platform/' + path;
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      cache: 'no-store',
      ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new RequestError('Mất kết nối. Kiểm tra mạng rồi thử lại.');
  }
  const data = await response.json().catch(() => null);
  if (!data) throw new RequestError('Máy chủ không trả lời. Vui lòng thử lại.');
  if (data.signedOut || data.code === 'UNAUTHENTICATED') {
    window.dispatchEvent(new Event('expired'));
    throw new RequestError('Phiên đã hết. Đăng nhập lại để tiếp tục.', 'EXPIRED');
  }
  if (response.status >= 500)
    throw new RequestError(
      method === 'GET'
        ? 'Không tải được dữ liệu. Vui lòng thử lại.'
        : 'Chưa xác định được kết quả. Kiểm tra danh sách trước khi gửi lại.',
    );
  if (!response.ok || data.code === 'OTP_REQUIRED')
    throw new RequestError(data.message || 'Không thực hiện được. Vui lòng thử lại.', data.code);
  return data;
}
export function useData<T>(path: string | null, version = 0) {
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([path, retry, version]);
  const [state, set] = useState<{ key: string; data?: T; error?: Error }>();
  useEffect(() => {
    if (!path) return;
    let active = true;
    api<T>(path).then(
      (data) => {
        if (active) set({ key, data });
      },
      (error) => {
        if (active) set({ key, error });
      },
    );
    return () => {
      active = false;
    };
  }, [key, path]);
  return { ...(state?.key === key ? state : {}), reload: () => setRetry((n) => n + 1) };
}
