/** Ngày trên lịch dạng `YYYY-MM-DD`. Tính bằng UTC để không lệch theo múi giờ của máy. */
export type Range = { from: string; to: string };
const DAY = 86_400_000;
const at = (ymd: string) => Date.parse(ymd + 'T00:00:00Z');
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const shiftDay = (day: string, n: number) => ymd(at(day) + n * DAY);
export function shiftMonth(month: string, n: number) {
  const [y, m] = month.split('-').map(Number);
  return ymd(Date.UTC(y!, m! - 1 + n, 1)).slice(0, 7);
}
/** 42 ngày từ thứ Hai, luôn 6 hàng để lịch không đổi chiều cao khi chuyển tháng. */
export function monthDays(month: string) {
  const first = month + '-01';
  const start = shiftDay(first, -((new Date(at(first)).getUTCDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => shiftDay(start, i));
}
export const order = (a: string, b: string): Range => (a <= b ? { from: a, to: b } : { from: b, to: a });
export const presets = (today: string) => ({
  today: { from: today, to: today },
  week: { from: shiftDay(today, -6), to: today },
  month: { from: shiftDay(today, -29), to: today },
  thisMonth: { from: today.slice(0, 8) + '01', to: today },
});
