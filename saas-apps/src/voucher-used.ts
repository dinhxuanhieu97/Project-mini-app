/**
 * Mã đã dùng hết lượt, nhớ trên máy khách (BR-029). Máy chủ không nói ở bước xem trước, vì sẽ cho người lạ dò số nào đã mua hàng.
 * Máy chỉ đoán theo lịch sử của chính nó: khách gõ tay mã thì vẫn gửi lên, máy chủ quyết.
 */
import type { VoucherOffer } from '@saas/schema';
import { store } from './cart';
import { VOUCHER_COPY } from './shop-copy';

/** Số lượt máy này đã dùng của từng mã; `full` là máy chủ đã báo hết lượt. */
export type VoucherUses = Record<string, number | 'full'>;

const key = (merchantId: string) => `vc-used:${merchantId}`;

export function readUses(merchantId: string): VoucherUses {
  try {
    const v = JSON.parse(store.get(key(merchantId)) ?? '') as unknown;
    return v && typeof v === 'object' ? (v as VoucherUses) : {};
  } catch {
    return {};
  }
}

/** Đơn đặt xong dùng mã (`'used'`), hoặc bị từ chối vì hết lượt (`'full'`). */
export function rememberUse(merchantId: string, code: string, what: 'used' | 'full') {
  const uses = readUses(merchantId);
  const before = uses[code];
  store.set(key(merchantId), { ...uses, [code]: what === 'full' || before === 'full' ? 'full' : (before ?? 0) + 1 });
}

/** Chuyển mã đã hết lượt sang nhóm chưa dùng được. Mã đang áp vào đơn (`current`) thì giữ nguyên. */
export const markUsedUp = (offers: VoucherOffer[], uses: VoucherUses, current?: string): VoucherOffer[] =>
  offers.map((v) => {
    const n = uses[v.code];
    const full = n === 'full' || (n !== undefined && v.perCustomerLimit !== undefined && n >= v.perCustomerLimit);
    return full && v.usable && v.code !== current ? { ...v, usable: false, reason: VOUCHER_COPY.usedUp } : v;
  });
