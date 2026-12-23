import { translator } from '../../../lib/i18n/messages';
import { shopLimitMessage } from './shop-limit';

const t = translator('vi', 'templates');

describe('hạn mức cửa hàng khi tạo từ mẫu (S226)', () => {
  it('chưa biết hạn mức, không giới hạn, hoặc còn chỗ thì không báo', () => {
    expect(shopLimitMessage(undefined, t)).toBeNull();
    expect(shopLimitMessage({ owned: 9, limit: null }, t)).toBeNull();
    expect(shopLimitMessage({ owned: 0, limit: 1 }, t)).toBeNull();
    expect(shopLimitMessage({ owned: 1, limit: 2 }, t)).toBeNull();
  });

  it('đã đủ suất thì báo kèm số đã có và mức gói', () => {
    expect(shopLimitMessage({ owned: 1, limit: 1 }, t)).toBe(
      'Gói của bạn cho tối đa 1 cửa hàng và bạn đã có 1. Vào cửa hàng hiện có để quản lý. Muốn tạo thêm, hãy xóa bớt một cửa hàng trước.',
    );
  });
});
