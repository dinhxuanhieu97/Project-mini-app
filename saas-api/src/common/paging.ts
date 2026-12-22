import { PAGE_SIZES } from '@saas/schema';
import { z } from 'zod';
import { badRequest } from './errors';

const PageQuery = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  size: z.coerce.number().refine((n) => (PAGE_SIZES as readonly number[]).includes(n)).default(PAGE_SIZES[0]),
});
export type PageRequest = z.infer<typeof PageQuery>;

/** Đọc `page`, `size` từ query của danh sách quản trị. */
export function readPaging(query: unknown): PageRequest {
  const parsed = PageQuery.safeParse(query);
  if (!parsed.success) throw badRequest('Số trang không hợp lệ');
  return parsed.data;
}

/** Trang thật sự sẽ trả: vượt quá thì về trang cuối. */
export function pageAt({ page, size }: PageRequest, total: number) {
  return { page: Math.min(page, Math.max(1, Math.ceil(total / size))), size, total };
}

/** Tham số cho `LIMIT … OFFSET …`. */
export const limitOffset = ({ page, size }: PageRequest) => [size, (page - 1) * size];
