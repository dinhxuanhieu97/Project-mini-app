/** Nơi khách đang mở Mini App. */
export type Channel = 'zalo' | 'web';

/**
 * Đoán kênh từ `User-Agent`, cùng dấu hiệu với `isInZalo` của Mini App.
 * Máy khách giả được giá trị này: chỉ dùng để chọn cách trả tiền cần mời (ADR-009), không dùng để cấp quyền.
 */
export const channelOf = (userAgent: string | undefined): Channel => (/zalo/i.test(userAgent ?? '') ? 'zalo' : 'web');
