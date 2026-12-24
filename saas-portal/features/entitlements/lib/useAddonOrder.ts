'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../lib/client';
import type { AddonOrder } from './orders';

export const ORDER_URL = '/api/proxy/manage/addons/order';

/** Đơn mua đang chờ tiền của cửa hàng; còn chờ thì tự hỏi lại để màn hình đổi ngay khi tiền về. */
export function useAddonOrder(merchantId: string, enabled: boolean, pollMs: number) {
  const [order, setOrder] = useState<AddonOrder | null>(null);
  // Câu trả lời của lượt hỏi cũ không được đè lên kết quả vừa mua hay vừa hủy.
  const turn = useRef(0);

  const put = useCallback((next: AddonOrder | null) => {
    turn.current += 1;
    setOrder(next);
  }, []);

  const load = useCallback(async () => {
    const mine = turn.current;
    const r = await api<{ order: AddonOrder | null }>(ORDER_URL, { merchantId });
    if (mine === turn.current) setOrder(r.order);
  }, [merchantId]);

  useEffect(() => {
    put(null);
    // Không tải được thì chỉ thiếu dòng "đang chờ tiền"; trang vẫn dùng được.
    if (enabled) load().catch(() => undefined);
  }, [enabled, load, put]);

  const waiting = enabled && order?.status === 'pending';
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      if (!document.hidden) load().catch(() => undefined);
    }, pollMs);
    return () => clearInterval(timer);
  }, [waiting, load, pollMs]);

  return { order, put, load };
}
