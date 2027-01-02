'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useLocale } from 'use-intl';
import { pickLocale } from './i18n/locales';
import { errorText } from './i18n/errors';
import type { Me } from './rules';
export const Portal = createContext('');
export const Session = createContext<{
  me: Me;
  done: (message: string) => void;
  /** Giữ câu báo qua lần chuyển trang kế, khi thao tác tự đưa người dùng sang trang khác. */
  carry: () => void;
  /** Sửa hồ sơ đang giữ sau khi API đã lưu, để đầu trang và hộp xác nhận dùng giá trị mới ngay. */
  update: (fields: Partial<Me>) => void;
} | null>(null);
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
  const t = errorText(pickLocale(document.documentElement.lang));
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
    throw new RequestError(t('network'));
  }
  const data = await response.json().catch(() => null);
  if (!data) throw new RequestError(t('noResponse'));
  if (data.signedOut || data.code === 'UNAUTHENTICATED') {
    window.dispatchEvent(new Event('expired'));
    throw new RequestError(t('expired'), 'EXPIRED');
  }
  if (data.code === 'SEPAY_UNREACHABLE' || data.code === 'MAIL_FAILED' || data.code === 'MAIL_UNAVAILABLE') throw new RequestError(data.message, data.code);
  if (response.status >= 500) throw new RequestError(method === 'GET' || path.endsWith('/search') ? t('read') : t('write'));
  if (!response.ok || data.code === 'OTP_REQUIRED') throw new RequestError(data.message || t('failed'), data.code);
  return data;
}
export function useData<T>(path: string | null, version = 0) {
  const [retry, setRetry] = useState(0);
  const locale = useLocale();
  const key = JSON.stringify([path, retry, version]);
  const [state, set] = useState<{ key: string; data?: T; error?: Error; locale?: string }>();
  useEffect(() => {
    // Dữ liệu đã lưu không phụ thuộc ngôn ngữ. Chỉ tải lại lỗi hoặc yêu cầu đang chờ.
    if (!path || (state?.key === key && state.data !== undefined)) return;
    let active = true;
    api<T>(path).then(
      (data) => {
        if (active) set({ key, data });
      },
      (error) => {
        if (active) set({ key, error, locale });
      },
    );
    return () => {
      active = false;
    };
  }, [key, path, locale]);
  const refresh = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api<T>(path);
      set((prev) => prev?.key === key ? { key, data } : prev);
    } catch {
      // Tải nền thất bại thì giữ dữ liệu đang xem.
    }
  }, [key, path]);
  const fresh = state?.key === key && (!state.error || state.locale === locale) ? state : undefined;
  // Không trả `key` nội bộ: nơi gọi rải kết quả vào component thì React hiểu nhầm là key của nó.
  return {
    data: fresh?.data,
    error: fresh?.error,
    refresh,
    reload: () => setRetry((n) => n + 1),
  };
}
