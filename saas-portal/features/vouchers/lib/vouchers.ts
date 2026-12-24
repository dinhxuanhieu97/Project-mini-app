/** Biểu mẫu và chữ của trang Mã giảm giá (S195). Mã thuần, có test. */
import {
  MAX_VOUCHER_MONEY, MAX_VOUCHER_PER_CUSTOMER, MAX_VOUCHER_USES, VOUCHER_CODE, VOUCHER_FILTERS, tidyVoucherCode, voucherDiscount,
  type ManageVoucher, type PublicVoucher, type VoucherFilter, type VoucherStyle, type VoucherTerms, type VoucherType,
} from '@saas/schema';
import type { Format } from '../../../lib/i18n/format';
import { vnToday } from '../../../lib/i18n/format';
import type { T } from '../../../lib/i18n/messages';
import { readMoney } from '../../profile/lib/shipping';

type Text = T<'vouchers'>;

/** Rỗng = tất cả. */
export const TABS: readonly (VoucherFilter | '')[] = ['', ...VOUCHER_FILTERS];

export interface VoucherForm {
  type: VoucherType;
  value: string;
  maxDiscount: string;
  minSubtotal: string;
  code: string;
  name: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  totalLimit: string;
  perCustomerLimit: string;
  hidden: boolean;
  style: VoucherStyle;
}
export type VoucherField = keyof VoucherForm;
export type VoucherErrors = Partial<Record<VoucherField, string>>;
/** Thứ tự trên màn, để đưa con trỏ tới ô sai đầu tiên. */
export const FIELD_ORDER: VoucherField[] = ['type', 'value', 'maxDiscount', 'minSubtotal', 'code', 'name', 'startDate', 'startTime', 'endDate', 'endTime', 'totalLimit', 'perCustomerLimit', 'hidden', 'style'];
export const ADVANCED: VoucherField[] = ['totalLimit', 'perCustomerLimit', 'hidden'];
/** Ô còn sửa được khi mã đã có khách dùng. */
export const OPEN_WHEN_USED: VoucherField[] = ['name', 'endDate', 'endTime', 'totalLimit', 'style'];

const DAY_MS = 86_400_000;
const RUN_DAYS = 30;

/** Giờ Việt Nam của một thời điểm, tách cho ô ngày và ô giờ. */
const split = (iso: string | number) => {
  const vn = new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString();
  return { date: vn.slice(0, 10), time: vn.slice(11, 16) };
};
const join = (date: string, time: string) => (date && time ? `${date}T${time}:00+07:00` : '');

/** Mã mới: dùng được ngay, chạy 30 ngày. */
export function emptyForm(now = Date.now()): VoucherForm {
  const start = split(now);
  return {
    type: 'percent', value: '', maxDiscount: '', minSubtotal: '', code: '', name: '',
    startDate: start.date, startTime: start.time, endDate: vnToday(now + RUN_DAYS * DAY_MS), endTime: '23:59',
    totalLimit: '', perCustomerLimit: '1', hidden: false, style: 'stub',
  };
}

export function formOf(v: ManageVoucher, f: Format): VoucherForm {
  const start = split(v.startsAt);
  const end = split(v.endsAt);
  const number = (n: number | null) => (n ? f.number(n) : '');
  return {
    type: v.type, value: number(v.value), maxDiscount: number(v.maxDiscount), minSubtotal: number(v.minSubtotal), code: v.code, name: v.name,
    startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time,
    totalLimit: number(v.totalLimit), perCustomerLimit: String(v.perCustomerLimit), hidden: !v.listed, style: v.style,
  };
}

export const sameForm = (a: VoucherForm, b: VoucherForm) => FIELD_ORDER.every((k) => a[k] === b[k]);

export interface VoucherBody extends VoucherTerms {
  code: string;
  name: string;
  startsAt: string;
  endsAt: string;
  totalLimit: number | null;
  perCustomerLimit: number;
  listed: boolean;
  style: VoucherStyle;
}

/** `saved`: mã đang sửa. Giờ không đổi thì gửi lại đúng giờ cũ, kể cả phần giây mà ô nhập không hiện. */
export function readForm(form: VoucherForm, t: Text, f: Format, saved?: ManageVoucher, now = Date.now()): { body: VoucherBody; errors: VoucherErrors } {
  const errors: VoucherErrors = {};
  const count = (field: 'totalLimit' | 'perCustomerLimit', max: number) => {
    const n = readMoney(form[field]);
    if (n !== null && !(n >= 1 && n <= max)) errors[field] = t('error.count', { max });
    return n;
  };
  const money = (field: 'maxDiscount' | 'minSubtotal') => {
    const n = readMoney(form[field]);
    if (Number.isNaN(n)) errors[field] = t('error.money', { amount: f.number(50_000) });
    else if (n !== null && n > MAX_VOUCHER_MONEY) errors[field] = t('error.max', { max: f.vnd(MAX_VOUCHER_MONEY) });
    return n;
  };

  let value = 0;
  if (form.type === 'percent') {
    value = Number(form.value.trim().replace(/\s*%$/, '') || NaN);
    if (!Number.isInteger(value) || value < 1 || value > 100) errors.value = t('error.percent');
  } else if (form.type === 'amount') {
    value = readMoney(form.value) ?? 0;
    if (!(value >= 1)) errors.value = t('error.amount', { amount: f.number(50_000) });
    else if (value > MAX_VOUCHER_MONEY) errors.value = t('error.max', { max: f.vnd(MAX_VOUCHER_MONEY) });
  }
  // 0 ở ô "tối đa" chỉ có thể là gõ nhầm; bỏ trống mới là không giới hạn.
  const maxDiscount = form.type === 'percent' ? money('maxDiscount') : null;
  if (maxDiscount === 0) errors.maxDiscount = t('error.capZero');
  const minSubtotal = money('minSubtotal') ?? 0;

  const code = tidyVoucherCode(form.code);
  if (!code) errors.code = t('error.codeMissing');
  else if (!VOUCHER_CODE.test(code)) errors.code = t('error.code');

  const time = (at: string, date: string, clock: string, old?: string) => {
    if (!old) return at;
    const was = split(old);
    return was.date === date && was.time === clock ? old : at;
  };
  const startsAt = time(join(form.startDate, form.startTime), form.startDate, form.startTime, saved?.startsAt);
  const endsAt = time(join(form.endDate, form.endTime), form.endDate, form.endTime, saved?.endsAt);
  if (!form.startDate) errors.startDate = t('error.date');
  else if (!form.startTime) errors.startTime = t('error.time');
  if (!form.endDate) errors.endDate = t('error.date');
  else if (!form.endTime) errors.endTime = t('error.time');
  else if (startsAt && Date.parse(endsAt) <= Date.parse(startsAt)) errors.endDate = t('error.endBeforeStart');
  else if (endsAt !== saved?.endsAt && Date.parse(endsAt) <= now) errors.endDate = t('error.endPast');

  const totalLimit = count('totalLimit', MAX_VOUCHER_USES);
  if (saved && totalLimit !== null && totalLimit < saved.used) errors.totalLimit = t('error.belowUsed', { n: saved.used });
  const perCustomerLimit = count('perCustomerLimit', MAX_VOUCHER_PER_CUSTOMER);
  if (perCustomerLimit === null) errors.perCustomerLimit = t('error.count', { max: MAX_VOUCHER_PER_CUSTOMER });

  return { body: { type: form.type, value, maxDiscount, minSubtotal, code, name: form.name.trim(), startsAt, endsAt, totalLimit, perCustomerLimit: perCustomerLimit ?? 1, listed: !form.hidden, style: form.style }, errors };
}

/** "Giảm 20%", viết theo ngôn ngữ của Portal. */
export const offerText = (v: Pick<VoucherTerms, 'type' | 'value'>, t: Text, f: Format) =>
  v.type === 'freeship' ? t('offer.freeship') : t('offer.off', { off: v.type === 'percent' ? `${v.value}%` : f.vnd(v.value) });

/** "tối đa 50.000đ", "đơn từ 199.000đ". */
const capText = (v: VoucherTerms, t: Text, f: Format) => (v.maxDiscount ? [t('offer.cap', { amount: f.vnd(v.maxDiscount) })] : []);
export const termsText = (v: VoucherTerms, t: Text, f: Format) => [...capText(v, t, f), v.minSubtotal ? t('offer.from', { amount: f.vnd(v.minSubtotal) }) : t('offer.any')];

/** Câu Tóm tắt dưới biểu mẫu; đang nhập dở hoặc sai ô tiền thì chưa có gì để tóm tắt. */
export function summaryText({ body, errors }: ReturnType<typeof readForm>, t: Text, f: Format): string | undefined {
  if (errors.value || errors.maxDiscount || errors.minSubtotal) return undefined;
  return t('summary', { text: [offerText(body, t, f), ...capText(body, t, f), body.minSubtotal ? t('offer.forFrom', { amount: f.vnd(body.minSubtotal) }) : t('offer.forAny')].join(t('comma')) });
}

const SAMPLE = 200_000;

/**
 * Giảm từ một nửa trở lên ở đơn nhỏ nhất dùng được mã thì hỏi lại, vì hay do gõ thừa số 0.
 * Mã giảm số tiền mà không đặt mức đơn tối thiểu cũng rơi vào đây: đơn nhỏ thì khách không trả đồng nào.
 */
export function bigDiscount(v: VoucherTerms): { goods: number; pay: number } | undefined {
  if (v.type === 'freeship') return undefined;
  const goods = v.minSubtotal || (v.type === 'percent' ? SAMPLE : v.value);
  const off = voucherDiscount(v, goods);
  return off * 2 >= goods ? { goods, pay: goods - off } : undefined;
}

/** Bỏ các ký tự dễ đọc nhầm (0 và O, 1 và I). */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const random = (n: number, pick: () => number) => Array.from({ length: n }, () => LETTERS[Math.floor(pick() * LETTERS.length)]).join('');

/** Mã gợi ý theo mức giảm. Mã ẩn thì toàn ký tự ngẫu nhiên, để người lạ không đoán ra. */
export function suggestCode(form: Pick<VoucherForm, 'type' | 'value' | 'hidden'>, pick: () => number = Math.random): string {
  if (form.hidden) return random(8, pick);
  if (form.type === 'freeship') return `FREESHIP${random(2, pick)}`;
  const n = form.type === 'percent' ? Number(form.value.replace(/\D/g, '')) : readMoney(form.value) || 0;
  const off = !n ? '' : form.type === 'percent' ? (n <= 100 ? String(n) : '') : n % 1000 === 0 && n < 10_000_000 ? `${n / 1000}K` : '';
  return `GIAM${off}${random(2, pick)}`;
}

/** Vé cho khung xem trước, lấy từ số đang nhập; ô chưa nhập thì để giá trị trung tính. */
export function previewVoucher({ body }: ReturnType<typeof readForm>): PublicVoucher {
  const safe = (n: number | null) => (n && Number.isFinite(n) && n > 0 ? n : 0);
  const cap = safe(body.maxDiscount);
  return {
    code: body.code || '····',
    name: body.name,
    type: body.type,
    value: safe(body.value),
    ...(cap ? { maxDiscount: cap } : {}),
    minSubtotal: safe(body.minSubtotal),
    endsAt: Number.isNaN(Date.parse(body.endsAt)) ? new Date().toISOString() : body.endsAt,
    style: body.style,
  };
}

export const emptyVouchers = (tab: VoucherFilter | '', q: string, t: Text) => (q ? t('empty.search', { q }) : tab ? t(`empty.${tab}`) : t('empty.all'));
