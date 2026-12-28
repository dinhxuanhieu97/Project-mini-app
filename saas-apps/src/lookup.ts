/** Tra cứu hồ sơ (S345): kiểm nhập, gọi API, nhớ vài lần tra gần nhất trên máy. Không đụng giao diện. */
import { DossierLookupInput, DossierLookupResult } from '@saas/schema';

export const lookupKey = (merchantId: string) => `saas.lookup.${merchantId}`;
export const LOOKUP_REMEMBER = 5;

export interface LookupDraft {
  code: string;
  phoneLast4: string;
}
export type LookupField = keyof LookupDraft;
export type LookupErrors = Partial<Record<LookupField, string>>;

export const NOT_FOUND = 'Không tìm thấy hồ sơ khớp mã biên nhận và 4 số cuối điện thoại. Kiểm tra lại giấy biên nhận.';
export const OFFLINE = 'Chưa tra được. Kiểm tra mạng rồi bấm Thử lại.';
export const CLOSED = 'Đơn vị chưa mở tra cứu hồ sơ qua ứng dụng.';

export function checkLookup(d: LookupDraft): LookupErrors {
  const r = DossierLookupInput.safeParse(d);
  if (r.success) return {};
  const out: LookupErrors = {};
  for (const issue of r.error.issues) {
    const field = issue.path[0];
    if ((field === 'code' || field === 'phoneLast4') && !out[field]) out[field] = issue.message;
  }
  return out;
}

export type LookupResult =
  | { ok: true; dossier: DossierLookupResult }
  /** `kind`: not_found (sai mã hoặc 4 số, hay mã đang bị khóa), limited (quá nhiều lần), closed (cửa hàng không mở), offline. */
  | { ok: false; kind: 'not_found' | 'limited' | 'closed' | 'offline' | 'invalid'; message: string; errors: LookupErrors };

export async function lookupDossier(apiUrl: string, merchantId: string, d: LookupDraft, fetchFn: typeof fetch = fetch): Promise<LookupResult> {
  try {
    const res = await fetchFn(`${apiUrl.replace(/\/$/, '')}/v1/public/dossiers/lookup?merchantId=${encodeURIComponent(merchantId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(d),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      const parsed = DossierLookupResult.safeParse(body);
      return parsed.success ? { ok: true, dossier: parsed.data } : { ok: false, kind: 'offline', message: OFFLINE, errors: {} };
    }
    if (res.status === 404) {
      return body.code === 'DOSSIER_NOT_FOUND'
        ? { ok: false, kind: 'not_found', message: typeof body.message === 'string' ? body.message : NOT_FOUND, errors: {} }
        : { ok: false, kind: 'closed', message: CLOSED, errors: {} };
    }
    if (body.code === 'FEATURE_DISABLED') return { ok: false, kind: 'closed', message: CLOSED, errors: {} };
    if (res.status === 429) return { ok: false, kind: 'limited', message: typeof body.message === 'string' ? body.message : OFFLINE, errors: {} };
    if (res.status === 400 && Array.isArray(body.issues)) {
      const errors: LookupErrors = {};
      for (const issue of body.issues as { path: (string | number)[]; message: string }[]) {
        const field = issue.path[0];
        if (field === 'code' || field === 'phoneLast4') errors[field] = issue.message;
      }
      return { ok: false, kind: 'invalid', message: typeof body.message === 'string' ? body.message : OFFLINE, errors };
    }
    return { ok: false, kind: 'offline', message: OFFLINE, errors: {} };
  } catch {
    return { ok: false, kind: 'offline', message: OFFLINE, errors: {} };
  }
}

export interface SavedLookup {
  code: string;
  phoneLast4: string;
  procedureName: string;
}

/** Đọc danh sách đã lưu; bỏ mục hỏng để một giá trị lạ trong máy không làm hỏng màn. */
export function parseSaved(raw: unknown): SavedLookup[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is SavedLookup => !!x && typeof x === 'object'
      && typeof (x as SavedLookup).code === 'string' && /^[0-9]{4}$/.test(String((x as SavedLookup).phoneLast4))
      && typeof (x as SavedLookup).procedureName === 'string')
    .slice(0, LOOKUP_REMEMBER);
}

/** Lần tra mới lên đầu, cùng mã thì thay, giữ tối đa 5. */
export function remember(list: SavedLookup[], item: SavedLookup): SavedLookup[] {
  return [item, ...list.filter((x) => x.code !== item.code)].slice(0, LOOKUP_REMEMBER);
}

export const forget = (list: SavedLookup[], code: string) => list.filter((x) => x.code !== code);

/** "2026-12-24" → "24/12/2026", không qua múi giờ. */
export function viDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
