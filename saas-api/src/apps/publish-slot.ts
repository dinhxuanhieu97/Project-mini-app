import { HttpStatus } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { ApiError } from '../common/errors';

/**
 * Gói chỉ cho một cửa hàng được xuất bản (S318): trước khi đưa bản mới ra cho khách, cửa hàng khác của chủ phải về bản nháp.
 * Không tự làm: người dùng phải xác nhận (`replace`). Gọi trong transaction có cả ngữ cảnh shop và người dùng.
 */
export async function takePublishSlot(c: PoolClient, replace: boolean): Promise<void> {
  const others = (await c.query<{ shop_name: string; mine: boolean }>('SELECT shop_name, mine FROM other_published_shops()')).rows;
  if (!others.length) return;
  // Không phải chủ của cửa hàng kia thì không được tắt nó, và cũng không được biết tên.
  if (others.some((o) => !o.mine)) {
    throw new ApiError(HttpStatus.FORBIDDEN, 'PUBLISH_LIMIT', 'Chủ cửa hàng đang có một cửa hàng khác được xuất bản. Chỉ chủ cửa hàng mới đổi được.');
  }
  if (!replace) {
    const names = others.map((o) => `“${o.shop_name}”`).join(', ');
    throw new ApiError(
      HttpStatus.CONFLICT,
      'PUBLISH_REPLACES_SHOP',
      `Gói của bạn chỉ xuất bản một cửa hàng. Nếu tiếp tục, ${names} sẽ về bản nháp: khách mở link hoặc mã QR của cửa hàng đó sẽ không vào được.`,
    );
  }
  await c.query('SELECT unpublish_other_shops()');
}
