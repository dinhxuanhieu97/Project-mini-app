export type Limits = { once: number; day: number; usedToday: number; unlimited: boolean };

export const remaining = (limits: Limits) => Math.max(0, limits.day - limits.usedToday);

export function creditWarning(delta: number, balance: number, limits: Limits) {
  if (!Number.isInteger(delta) || !delta) return 'invalid';
  const amount = Math.abs(delta);
  if (!limits.unlimited && (amount > limits.once || amount > remaining(limits))) return 'over';
  if (amount > 1_000_000) return 'maximum';
  if (balance + delta < 0) return 'insufficient';
  return null;
}

type Pending = { clientRef: string; delta: number; category: string; fingerprint: string };

// Chỉ lưu dấu đối chiếu, không lưu ghi chú, lý do nội bộ hay thông tin xác thực.
export function creditRequest(actor: string, shop: string, storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = sessionStorage) {
  const key = `credit.adjust:${actor}:${shop}`;
  function read(): Pending | null {
    const raw = storage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  }
  function finish(ref: string) {
    if (read()?.clientRef === ref) storage.removeItem(key);
  }
  return {
    read, finish,
    async begin(delta: number, input: Record<string, string>, expected: Pending | null) {
      const category = input.category!;
      const bytes = new TextEncoder().encode(JSON.stringify([delta, category, input.note!.trim(), input.reason!.trim()]));
      const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).join('.');
      const current = read();
      if (current?.clientRef !== expected?.clientRef || (current && current.fingerprint !== fingerprint)) return null;
      if (current) return current;
      const next = { clientRef: crypto.randomUUID(), delta, category, fingerprint };
      storage.setItem(key, JSON.stringify(next));
      return next;
    },
    failed(ref: string, retry: boolean, code?: string) {
      // Một lần xác thực sai không cho biết lần trước đã ghi hay chưa.
      const rejected = ['INSUFFICIENT_CREDIT', 'CREDIT_ONCE_LIMIT', 'CREDIT_DAY_LIMIT', 'INVALID_OTP',
        'INVALID_PASSWORD', 'OTP_REQUIRED', 'BAD_REQUEST', 'FORBIDDEN', 'NOT_FOUND'];
      if (!retry && code && rejected.includes(code)) finish(ref);
    },
  };
}
