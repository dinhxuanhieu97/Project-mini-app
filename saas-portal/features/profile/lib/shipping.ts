/** Biểu mẫu Giao hàng. Mã thuần, có test. */
import { MAX_FREE_FROM, MAX_SHIPPING_FEE, type ManageShipping, type ShippingInput } from '@saas/schema';
import type { Format } from '../../../lib/i18n/format';
import type { T } from '../../../lib/i18n/messages';

export interface ShippingForm {
  delivery: boolean;
  pickup: boolean;
  fee: string;
  freeFrom: string;
}
export type ShippingErrors = Partial<Record<'methods' | 'fee' | 'freeFrom', string>>;

const money = (n: number | null, f: Format) => (n === null ? '' : f.number(n));

export const shippingToForm = (s: ManageShipping, f: Format): ShippingForm => ({ delivery: s.delivery, pickup: s.pickup, fee: money(s.fee, f), freeFrom: money(s.freeFrom, f) });

/** Trống = null. Nhận "15000", "15.000", "15.000đ"; còn lại là NaN. */
export function readMoney(text: string): number | null {
  const t = text.trim().replace(/\s*(đ|vnđ|vnd)$/i, '');
  if (!t) return null;
  return /^\d+$/.test(t) || /^\d{1,3}([., ]\d{3})+$/.test(t) ? Number(t.replace(/\D/g, '')) : NaN;
}

/** Rời ô thì thêm dấu ngăn hàng nghìn cho dễ đọc; gõ sai thì để nguyên cho người dùng sửa. */
export function tidyMoney(text: string, f: Format): string {
  const n = readMoney(text);
  return n === null || Number.isNaN(n) ? text.trim() : money(n, f);
}

export function readShippingForm(f: ShippingForm, t: T<'profile'>, format: Format): { input: ShippingInput; errors: ShippingErrors } {
  const errors: ShippingErrors = {};
  let fee = readMoney(f.fee);
  let freeFrom = readMoney(f.freeFrom);
  if (!f.delivery && !f.pickup) errors.methods = t('shipping.needMethod');
  if (!f.delivery) {
    // Hai ô tiền đang ẩn: giữ số đúng để bật lại còn dùng, số sai thì bỏ thay vì báo lỗi ở chỗ không thấy.
    if (Number.isNaN(fee) || (fee ?? 0) > MAX_SHIPPING_FEE) fee = null;
    if (!fee || !freeFrom || freeFrom > MAX_FREE_FROM) freeFrom = null;
    return { input: { delivery: f.delivery, pickup: f.pickup, fee, freeFrom }, errors };
  }
  if (Number.isNaN(fee)) errors.fee = t('shipping.moneyOnly', { amount: format.number(15_000) });
  else if (fee !== null && fee > MAX_SHIPPING_FEE) errors.fee = t('shipping.feeMax', { max: format.vnd(MAX_SHIPPING_FEE) });
  if (Number.isNaN(freeFrom)) errors.freeFrom = t('shipping.moneyOnly', { amount: format.number(300_000) });
  else if (freeFrom === 0) errors.freeFrom = t('shipping.aboveZero');
  else if (freeFrom !== null && freeFrom > MAX_FREE_FROM) errors.freeFrom = t('shipping.max', { max: format.vnd(MAX_FREE_FROM) });
  else if (freeFrom !== null && fee === null) errors.fee = t('shipping.feeFirst');
  else if (freeFrom !== null && fee === 0) errors.freeFrom = t('shipping.freeAlready');
  return { input: { delivery: f.delivery, pickup: f.pickup, fee, freeFrom }, errors };
}

const SAMPLE = 200_000;

/** Câu cho shop biết khách sẽ thấy gì với số đang nhập. Đang nhập sai thì không nói. */
export function shippingExample(f: ShippingForm, t: T<'profile'>, format: Format): string | undefined {
  const { input, errors } = readShippingForm(f, t, format);
  if (!f.delivery || errors.fee || errors.freeFrom) return undefined;
  const fee = input.fee ?? null;
  const freeFrom = input.freeFrom ?? null;
  if (fee === null) return t('shipping.quoted');
  if (fee === 0) return t('shipping.alwaysFree');
  // Có mức miễn phí thấp thì lấy ví dụ nhỏ hơn mức đó.
  const goods = freeFrom === null || freeFrom > SAMPLE ? SAMPLE : Math.floor(freeFrom / 2 / 1000) * 1000;
  return [...(goods > 0 ? [t('shipping.sample', { goods: format.vnd(goods), total: format.vnd(goods + fee) })] : []), ...(freeFrom !== null ? [t('shipping.freeSample', { from: format.vnd(freeFrom) })] : [])].join(' ');
}
