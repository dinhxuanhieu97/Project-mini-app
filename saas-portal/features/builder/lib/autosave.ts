/** Tự lưu bản nháp sau một khoảng ngừng sửa. */
export const AUTOSAVE_MS = 2000;

export interface AutosaveInput {
  dirty: boolean;
  /** Bản nháp qua được kiểm tra (không còn khối lỗi). */
  valid: boolean;
  canEdit: boolean;
  /** Đang có thao tác thủ công (lưu, xuất bản, khôi phục). */
  busy: boolean;
  /** Máy chủ báo bản nháp đã bị sửa ở nơi khác: phải để người dùng quyết định, không tự ghi đè. */
  conflict: boolean;
}

export const shouldAutosave = (s: AutosaveInput) => s.dirty && s.valid && s.canEdit && !s.busy && !s.conflict;

/** Dòng trạng thái cạnh nút Lưu. */
export function saveStatus(s: AutosaveInput & { saving: boolean; failed: boolean }): string {
  if (s.saving) return 'Đang tự lưu…';
  if (!s.dirty) return 'Đã lưu';
  if (s.conflict) return 'Có thay đổi chưa lưu';
  if (!s.valid) return 'Có thay đổi chưa lưu (còn lỗi nên chưa tự lưu)';
  if (s.failed) return 'Chưa tự lưu được, sẽ thử lại khi bạn sửa tiếp. Bấm Lưu nháp để thử ngay';
  if (!s.canEdit) return 'Có thay đổi chưa lưu';
  return 'Có thay đổi, sẽ tự lưu sau ít giây';
}
