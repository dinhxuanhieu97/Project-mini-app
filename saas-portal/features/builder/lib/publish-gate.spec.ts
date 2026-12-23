import { draftBlock, publishBlock } from './publish-gate';

describe('điều kiện lưu và xuất bản của Builder', () => {
  it('màu còn chờ OK thì không lưu nháp được (S225)', () => {
    expect(draftBlock(0)).toBeNull();
    expect(draftBlock(2)).toBe('colorPending');
  });

  it('chưa xác minh email thì không xuất bản dù không có màu chờ (S227)', () => {
    expect(publishBlock({ pendingColors: 0, emailVerified: false })).toBe('verifyEmail');
    expect(publishBlock({ pendingColors: 1, emailVerified: false })).toBe('verifyEmail');
  });

  it('đã xác minh nhưng còn màu chờ thì chặn xuất bản (S225); không còn gì thì cho đi tiếp', () => {
    expect(publishBlock({ pendingColors: 1, emailVerified: true })).toBe('colorPending');
    expect(publishBlock({ pendingColors: 0, emailVerified: true })).toBeNull();
  });
});
