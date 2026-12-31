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

// Mất phản hồi rồi nhập sai mã 2 lớp vẫn phải giữ mã của lần đầu.
export function creditRequest() {
  let ref: string | undefined;
  let uncertain = false;
  return {
    id: () => ref ??= crypto.randomUUID(),
    failed(code?: string) {
      if (!code || code === 'EXPIRED') uncertain = true;
      if (!uncertain) ref = undefined;
    },
  };
}
