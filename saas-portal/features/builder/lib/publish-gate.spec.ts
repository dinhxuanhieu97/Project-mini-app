import { COLOR_PENDING_MESSAGE, VERIFY_EMAIL_MESSAGE, draftBlock, publishBlock } from './publish-gate';

describe('điều kiện lưu và xuất bản của Builder', () => {
  it('màu còn chờ OK thì không lưu nháp được (S225)', () => {
    expect(draftBlock(0)).toBeNull();
    expect(draftBlock(2)).toBe(COLOR_PENDING_MESSAGE);
  });

  it('chưa xác minh email thì không xuất bản dù không có màu chờ (S227)', () => {
    expect(publishBlock({ pendingColors: 0, emailVerified: false })).toBe(VERIFY_EMAIL_MESSAGE);
    expect(publishBlock({ pendingColors: 1, emailVerified: false })).toBe(VERIFY_EMAIL_MESSAGE);
  });

  it('đã xác minh nhưng còn màu chờ thì chặn xuất bản (S225); không còn gì thì cho đi tiếp', () => {
    expect(publishBlock({ pendingColors: 1, emailVerified: true })).toBe(COLOR_PENDING_MESSAGE);
    expect(publishBlock({ pendingColors: 0, emailVerified: true })).toBeNull();
  });
});
