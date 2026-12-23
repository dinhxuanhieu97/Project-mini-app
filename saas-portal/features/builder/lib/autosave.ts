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

/** Dòng trạng thái cạnh nút Lưu; trả khóa trong `builder.status`. */
export function saveStatus(s: AutosaveInput & { saving: boolean; failed: boolean }): 'saving' | 'saved' | 'dirty' | 'invalid' | 'failed' | 'soon' {
  if (s.saving) return 'saving';
  if (!s.dirty) return 'saved';
  if (s.conflict) return 'dirty';
  if (!s.valid) return 'invalid';
  if (s.failed) return 'failed';
  if (!s.canEdit) return 'dirty';
  return 'soon';
}
