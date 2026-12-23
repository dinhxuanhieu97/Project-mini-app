import { translator } from '../../../lib/i18n/messages';
import { AUTOSAVE_MS, saveStatus, shouldAutosave } from './autosave';

const ok = { dirty: true, valid: true, canEdit: true, busy: false, conflict: false };

describe('tự lưu', () => {
  it('chỉ tự lưu khi có thay đổi hợp lệ, được phép sửa, không bận, không xung đột', () => {
    expect(AUTOSAVE_MS).toBe(2000);
    expect(shouldAutosave(ok)).toBe(true);
    for (const k of ['dirty', 'valid', 'canEdit'] as const) expect(shouldAutosave({ ...ok, [k]: false })).toBe(false);
    expect(shouldAutosave({ ...ok, busy: true })).toBe(false);
    expect(shouldAutosave({ ...ok, conflict: true })).toBe(false);
  });
  it('dòng trạng thái nói đúng tình huống', () => {
    const s = (p: object) => translator('vi', 'builder')(`status.${saveStatus({ ...ok, saving: false, failed: false, ...p })}`);
    expect(s({ dirty: false })).toBe('Đã lưu');
    expect(s({ saving: true })).toBe('Đang tự lưu…');
    expect(s({})).toContain('sẽ tự lưu');
    expect(s({ valid: false })).toContain('còn lỗi');
    expect(s({ failed: true })).toContain('Chưa tự lưu được');
    expect(s({ conflict: true })).toBe('Có thay đổi chưa lưu');
  });
});
