import { useEffect, useState, type FormEvent } from 'react';
import { isDirty, markDirty } from './dirty';

/** Màn đang sửa dở: menu của Portal hỏi trước khi rời, trình duyệt cảnh báo khi tải lại hoặc đóng tab. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const release = markDirty();
    const warn = (e: BeforeUnloadEvent) => {
      if (isDirty()) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      release();
    };
  }, [dirty]);
}

/**
 * Cho biểu mẫu để trình duyệt giữ giá trị: gõ hay chọn gì thì coi là dở, lưu xong gọi `clear`.
 * Ô mật khẩu xác nhận không tính, vì nó không phải nội dung đang soạn.
 */
export function useFormUnsaved() {
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  return {
    dirty,
    onChange: (e: FormEvent) => {
      if ((e.target as HTMLInputElement).name !== 'password') setDirty(true);
    },
    mark: () => setDirty(true),
    clear: () => setDirty(false),
  };
}
