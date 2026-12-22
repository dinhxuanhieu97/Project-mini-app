/** Biểu mẫu Giao hàng. Mã thuần, có test. */
import { MAX_FREE_FROM, MAX_SHIPPING_FEE, type ManageShipping, type ShippingInput } from '@saas/schema';

export interface ShippingForm {
  delivery: boolean;
  pickup: boolean;
  fee: string;
  freeFrom: string;
}
export type ShippingErrors = Partial<Record<'methods' | 'fee' | 'freeFrom', string>>;

const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;
const money = (n: number | null) => (n === null ? '' : n.toLocaleString('vi-VN'));

export const shippingToForm = (s: ManageShipping): ShippingForm => ({ delivery: s.delivery, pickup: s.pickup, fee: money(s.fee), freeFrom: money(s.freeFrom) });

/** Trống = null. Nhận "15000", "15.000", "15.000đ"; còn lại là NaN. */
export function readMoney(text: string): number | null {
  const t = text.trim().replace(/\s*(đ|vnđ|vnd)$/i, '');
  if (!t) return null;
  return /^\d+$/.test(t) || /^\d{1,3}([., ]\d{3})+$/.test(t) ? Number(t.replace(/\D/g, '')) : NaN;
}

/** Rời ô thì thêm dấu chấm hàng nghìn cho dễ đọc; gõ sai thì để nguyên cho người dùng sửa. */
export function tidyMoney(text: string): string {
  const n = readMoney(text);
  return n === null || Number.isNaN(n) ? text.trim() : money(n);
}

export function readShippingForm(f: ShippingForm): { input: ShippingInput; errors: ShippingErrors } {
  const errors: ShippingErrors = {};
  let fee = readMoney(f.fee);
  let freeFrom = readMoney(f.freeFrom);
  if (!f.delivery && !f.pickup) errors.methods = 'Bật ít nhất một cách để khách nhận được hàng';
  if (!f.delivery) {
    // Hai ô tiền đang ẩn: giữ số đúng để bật lại còn dùng, số sai thì bỏ thay vì báo lỗi ở chỗ không thấy.
    if (Number.isNaN(fee) || (fee ?? 0) > MAX_SHIPPING_FEE) fee = null;
    if (!fee || !freeFrom || freeFrom > MAX_FREE_FROM) freeFrom = null;
    return { input: { delivery: f.delivery, pickup: f.pickup, fee, freeFrom }, errors };
  }
  if (Number.isNaN(fee)) errors.fee = 'Chỉ nhập số tiền, ví dụ 15.000';
  else if (fee !== null && fee > MAX_SHIPPING_FEE) errors.fee = `Phí giao tối đa ${vnd(MAX_SHIPPING_FEE)}`;
  if (Number.isNaN(freeFrom)) errors.freeFrom = 'Chỉ nhập số tiền, ví dụ 300.000';
  else if (freeFrom === 0) errors.freeFrom = 'Nhập số lớn hơn 0, hoặc để trống';
  else if (freeFrom !== null && freeFrom > MAX_FREE_FROM) errors.freeFrom = `Tối đa ${vnd(MAX_FREE_FROM)}`;
  else if (freeFrom !== null && fee === null) errors.fee = 'Nhập phí giao trước, rồi mới đặt mức miễn phí';
  else if (freeFrom !== null && fee === 0) errors.freeFrom = 'Phí giao đang là 0đ nên không cần mức này. Hãy để trống';
  return { input: { delivery: f.delivery, pickup: f.pickup, fee, freeFrom }, errors };
}

const SAMPLE = 200_000;

/** Câu cho shop biết khách sẽ thấy gì với số đang nhập. Đang nhập sai thì không nói. */
export function shippingExample(f: ShippingForm): string | undefined {
  const { input, errors } = readShippingForm(f);
  if (!f.delivery || errors.fee || errors.freeFrom) return undefined;
  const fee = input.fee ?? null;
  const freeFrom = input.freeFrom ?? null;
  if (fee === null) return 'Khách thấy "Phí giao: Cửa hàng báo riêng". Bạn báo phí khi gọi xác nhận đơn.';
  if (fee === 0) return 'Mọi đơn giao tận nơi đều miễn phí giao.';
  // Có mức miễn phí thấp thì lấy ví dụ nhỏ hơn mức đó.
  const goods = freeFrom === null || freeFrom > SAMPLE ? SAMPLE : Math.floor(freeFrom / 2 / 1000) * 1000;
  return [...(goods > 0 ? [`Đơn ${vnd(goods)}: khách trả ${vnd(goods + fee)}.`] : []), ...(freeFrom !== null ? [`Đơn từ ${vnd(freeFrom)}: miễn phí giao.`] : [])].join(' ');
}
