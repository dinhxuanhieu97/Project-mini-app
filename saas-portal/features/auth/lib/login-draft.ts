/** Chữ đang gõ dở ở trang đăng nhập, giữ qua lần tải lại khi đổi ngôn ngữ (S404). */
export interface LoginDraft {
  mode: 'login' | 'register';
  remember: boolean;
  email: string;
  name: string;
  shopName: string;
}

/** Chỉ lấy đúng ba ô này: mật khẩu và mã xác thực không được ghi vào trình duyệt. */
export function draftOf(mode: LoginDraft['mode'], remember: boolean, form: FormData): LoginDraft {
  const text = (name: string) => String(form.get(name) ?? '');
  return { mode, remember, email: text('email'), name: text('name'), shopName: text('shopName') };
}

export function readDraft(raw: string | null): LoginDraft | undefined {
  if (!raw) return undefined;
  try {
    const d = JSON.parse(raw) as Partial<Record<keyof LoginDraft, unknown>> | null;
    if (!d || typeof d !== 'object') return undefined;
    const text = (v: unknown) => (typeof v === 'string' ? v : '');
    return { mode: d.mode === 'register' ? 'register' : 'login', remember: d.remember !== false, email: text(d.email), name: text(d.name), shopName: text(d.shopName) };
  } catch {
    return undefined;
  }
}
