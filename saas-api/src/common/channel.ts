/** Nơi khách đang mở Mini App. */
export type Channel = 'zalo' | 'web';

/** Tên miền Zalo dùng để chạy Mini App; hiện là `h5.zdn.vn`. */
const ZALO_HOST = /(^|\.)(zdn\.vn|zadn\.vn|zalo\.me|zaloapp\.com|zaloplatforms\.com)$/i;

/** Trang gọi API là trang web nằm ngoài Zalo. `Origin` thiếu, `null` hay lạ thì chưa kết luận được: trả `false`. */
function outsideZalo(origin: string | undefined): boolean {
  if (!origin || !URL.canParse(origin)) return false;
  const { protocol, hostname } = new URL(origin);
  return /^https?:$/.test(protocol) && !ZALO_HOST.test(hostname);
}

/**
 * Đoán kênh: app Zalo ghi "zalo" trong `User-Agent`, kể cả khi khách chỉ mở link web của shop trong app (S437).
 * `Origin` tách hai trường hợp đó; chưa chắc thì coi là trong Zalo.
 * Máy khách giả được cả hai giá trị: chỉ dùng để chọn cách trả tiền cần mời (ADR-009), không dùng để cấp quyền.
 */
export const channelOf = (userAgent: string | undefined, origin: string | undefined): Channel =>
  /zalo/i.test(userAgent ?? '') && !outsideZalo(origin) ? 'zalo' : 'web';
