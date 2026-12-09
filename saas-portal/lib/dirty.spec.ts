import { confirmLeave, discardAll, isDirty, markDirty } from './dirty';

describe('dấu chưa lưu', () => {
  afterEach(discardAll);

  it('đóng một biểu mẫu không xóa dấu của biểu mẫu khác', () => {
    const a = markDirty();
    const b = markDirty();
    a();
    a();
    expect(isDirty()).toBe(true);
    b();
    expect(isDirty()).toBe(false);
  });

  it('không có gì dở thì cho đi mà không hỏi', () => {
    expect(confirmLeave()).toBe(true);
  });
});
