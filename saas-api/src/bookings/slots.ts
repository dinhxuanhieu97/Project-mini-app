/** Tính giờ còn chỗ. Mã thuần, có test. Mốc thời gian là mili giây epoch. */
import { minutesOf, timeOf, vnDate, vnInstant } from '@saas/schema';

export interface Busy {
  start: number;
  end: number;
  staffId: string | null;
}

export interface Hours {
  openDays: number[];
  openTime: string;
  closeTime: string;
  stepMinutes: number;
  leadMinutes: number;
  maxDaysAhead: number;
  capacity: number;
}

const DAY_MS = 86_400_000;

/** Những ngày (lịch Việt Nam) còn nhận đặt: từ hôm nay tới `maxDaysAhead`, đúng thứ shop mở cửa. */
export function openDates(h: Pick<Hours, 'openDays' | 'maxDaysAhead'>, now: Date): string[] {
  return Array.from({ length: h.maxDaysAhead + 1 }, (_, i) => vnDate(new Date(now.getTime() + i * DAY_MS))).filter((d) =>
    h.openDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay()),
  );
}

/** Số lịch chạy cùng lúc nhiều nhất trong khoảng [start, end). */
function peak(list: Busy[], start: number): number {
  const points = [start, ...list.map((b) => b.start).filter((t) => t > start)];
  return Math.max(0, ...points.map((p) => list.filter((b) => b.start <= p && b.end > p).length));
}

/**
 * Còn chỗ cho khoảng này không. Có nhân viên: mỗi người một khách một lúc, lịch chưa gán ai
 * vẫn chiếm một người. Không khai nhân viên: tối đa `capacity` khách cùng lúc.
 * Trả null nếu hết chỗ; `staffId` null khi shop không khai nhân viên.
 */
export function findSeat(start: number, end: number, staff: string[], capacity: number, busy: Busy[], wanted?: string): { staffId: string | null } | null {
  const overlap = busy.filter((b) => b.start < end && b.end > start);
  if (!staff.length) return !wanted && peak(overlap, start) < capacity ? { staffId: null } : null;
  const free = staff.filter((id) => !overlap.some((b) => b.staffId === id));
  if (free.length <= peak(overlap.filter((b) => b.staffId === null), start)) return null;
  if (wanted) return free.includes(wanted) ? { staffId: wanted } : null;
  return { staffId: free[0]! };
}

export function freeSlots(h: Hours, date: string, durationMin: number, staff: string[], busy: Busy[], now: Date, wanted?: string): string[] {
  if (!openDates(h, now).includes(date)) return [];
  const earliest = now.getTime() + h.leadMinutes * 60_000;
  const out: string[] = [];
  for (let m = minutesOf(h.openTime); m + durationMin <= minutesOf(h.closeTime); m += h.stepMinutes) {
    const start = vnInstant(date, timeOf(m)).getTime();
    if (start >= earliest && findSeat(start, start + durationMin * 60_000, staff, h.capacity, busy, wanted)) out.push(timeOf(m));
  }
  return out;
}
