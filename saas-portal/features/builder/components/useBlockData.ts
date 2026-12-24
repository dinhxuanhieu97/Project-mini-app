'use client';
import type { BlockData } from '@saas/blocks';
import { CONTENT_KINDS, type ContentKind, type ManageProfile, type ManageVoucher, type Paged } from '@saas/schema';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/client';
import { toBlockData, type ManageItem } from '../lib/preview';

/** Nội dung CMS cho khung xem trước bản nháp. Lỗi ở đây không chặn việc sửa giao diện. */
export function useBlockData(merchantId: string, version = 0) {
  const [data, setData] = useState<BlockData>();
  useEffect(() => {
    const lists = Promise.all(CONTENT_KINDS.map((k) => api<ManageItem[]>(`/api/proxy/manage/content/${k}`, { merchantId }).then((items) => [k, items] as const)));
    // Mã giảm giá không tải được thì vẫn xem trước phần còn lại.
    const vouchers = api<Paged<ManageVoucher>>('/api/proxy/manage/vouchers?status=running&size=50', { merchantId }).then((r) => r.items, () => []);
    Promise.all([lists, api<ManageProfile>('/api/proxy/manage/profile', { merchantId }), vouchers])
      .then(([pairs, profile, running]) => setData(toBlockData(Object.fromEntries(pairs) as Record<ContentKind, ManageItem[]>, profile, running)))
      .catch(() => undefined);
  }, [merchantId, version]);
  return data;
}
