/**
 * Bắt đầu bán gói (S512): hạ mức gói Miễn phí, cấp bù phần chênh cho mọi cửa hàng đang có, mở bán gói Bán hàng.
 * Chạy bằng quyền chủ DB. Sau đó đặt PLATFORM_PLANS_ON_SALE=1 rồi khởi động lại API thì Portal mới hiện nút mua.
 */
import { Client } from 'pg';
import { adminUrl } from '../src/config';

export async function openPlans(url: string): Promise<number> {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    return (await c.query('SELECT plans_open_sale() AS n')).rows[0].n;
  } finally {
    await c.end();
  }
}

async function main() {
  if (process.argv[2] !== '--dong-y') {
    throw new Error('Lệnh này hạ mức gói Miễn phí cho cửa hàng tạo mới (100 sản phẩm, 1 chi nhánh) và mở bán gói. Chắc chắn thì chạy: pnpm plans-open --dong-y');
  }
  const n = await openPlans(adminUrl());
  console.log(n ? `Đã mở bán. Cấp bù hạn mức cho ${n} cửa hàng đang có.` : 'Đã mở bán. Không có cửa hàng nào cần cấp bù.');
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
