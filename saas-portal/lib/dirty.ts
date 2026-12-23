import { browserT } from './i18n/browser';

/**
 * Những chỗ đang có thay đổi chưa lưu, dùng chung giữa các màn sửa và thanh điều hướng của Portal.
 * Một trang có thể mở nhiều biểu mẫu nên đếm từng chỗ, đóng cái này không xóa dấu của cái kia.
 */
const pending = new Set<symbol>();

/** Đánh dấu một chỗ đang sửa dở; gọi hàm trả về để bỏ dấu. */
export function markDirty() {
  const mark = Symbol();
  pending.add(mark);
  return () => void pending.delete(mark);
}

export const isDirty = () => pending.size > 0;
/** Người dùng đã đồng ý bỏ hết: trình duyệt không hỏi thêm lần nữa khi rời trang. */
export const discardAll = () => pending.clear();

export const confirmDiscard = (dirty: boolean) => !dirty || window.confirm(browserT('common')('leave'));
export const confirmLeave = () => confirmDiscard(isDirty());
