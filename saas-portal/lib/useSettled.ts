import { useState } from 'react';

/** Đúng từ lần đầu mọi thứ sẵn sàng và giữ nguyên về sau: phần đã hiện không biến mất khi tải lại hay thử lại sau lỗi. */
export function useSettled(ready: boolean) {
  const [settled, setSettled] = useState(ready);
  if (ready && !settled) setSettled(true);
  return settled || ready;
}
