import type { SetupStatus } from '@saas/schema';
import { translator } from '../../../lib/i18n/messages';
import { nextStep, publishWarning, sampleReminder, setupProgress, setupSteps } from './setup';

const t = translator('vi', 'setup');
const status = (patch: Partial<SetupStatus> = {}): SetupStatus => ({
  services: 0, products: 0, sampleLeft: 0, published: false, bookingEnabled: false, bankAccount: false, emailEnabled: false, hidden: false, ...patch,
});
const ids = (s: SetupStatus) => setupSteps(s, true, t).map((x) => x.id);

describe('Các bước bắt đầu', () => {
  it('chỉ nêu bước hợp với thứ cửa hàng bán', () => {
    expect(ids(status({ services: 4, sampleLeft: 6 }))).toEqual(['content', 'booking', 'publish', 'email']);
    expect(ids(status({ products: 4 }))).toEqual(['content', 'publish', 'bank', 'email']);
    expect(ids(status())).toEqual(['content', 'publish', 'email']);
  });

  it('nội dung: shop trống thì mời thêm, còn mục mẫu thì chưa xong', () => {
    expect(setupSteps(status(), true, t)[0]).toMatchObject({ title: 'Thêm sản phẩm hoặc dịch vụ', done: false });
    const spa = setupSteps(status({ services: 4, sampleLeft: 2 }), true, t)[0]!;
    expect(spa).toMatchObject({ done: false, action: { label: 'Sửa dịch vụ', href: '/content/service' } });
    expect(spa.why).toContain('Còn 2 mục mẫu');
    expect(setupSteps(status({ products: 3 }), true, t)[0]!.done).toBe(true);
  });

  it('mở sẵn bước chưa xong đầu tiên', () => {
    expect(nextStep(setupSteps(status({ services: 1 }), true, t))).toBe('booking');
    expect(nextStep(setupSteps(status({ products: 1, published: true, bankAccount: true, emailEnabled: true }), true, t))).toBeNull();
  });

  it('không tính cài đặt tùy chọn vào tiến độ và không mở chúng như bước kế tiếp', () => {
    const steps = setupSteps(status({ products: 2, published: true }), true, t);
    expect(setupProgress(steps)).toEqual({ done: 2, total: 2, all: true });
    expect(nextStep(steps)).toBeNull();
    expect(setupProgress(setupSteps(status({ services: 2, published: true }), true, t))).toEqual({ done: 2, total: 3, all: false });
  });

  it('quản trị viên không được mời làm việc chỉ chủ shop làm được', () => {
    const steps = setupSteps(status({ products: 1, published: true }), false, t);
    for (const id of ['bank', 'email']) {
      const step = steps.find((x) => x.id === id)!;
      expect(step.action).toBeUndefined();
      expect(step.why).toContain('Chỉ chủ cửa hàng');
    }
    expect(nextStep(steps)).toBeNull();
  });

  it('nhắc trước lần xuất bản đầu khi còn mục mẫu, kèm đường tới chỗ sửa', () => {
    const warning = publishWarning(status({ services: 4, sampleLeft: 3 }), t)!;
    expect(warning.text).toContain('Còn 3 mục mẫu');
    expect(warning.action).toEqual({ label: 'Sửa dịch vụ', href: '/content/service' });
    expect(publishWarning(status({ products: 4, sampleLeft: 1 }), t)!.action?.href).toBe('/content/product');
  });

  it('không nhắc khi đã xuất bản hoặc không còn mục mẫu', () => {
    expect(publishWarning(status({ services: 4, sampleLeft: 3, published: true }), t)).toBeNull();
    expect(publishWarning(status({ services: 4 }), t)).toBeNull();
  });

  it('sau khi đổi mẫu: nhắc hàng mẫu còn lại, trừ khi lời nhắc xuất bản đã nói rồi', () => {
    expect(sampleReminder(status({ products: 4, sampleLeft: 2, published: true }), t)).toMatchObject({ href: '/content/product', label: 'Sửa sản phẩm' });
    expect(sampleReminder(status({ products: 4, sampleLeft: 2 }), t)).toBeNull();
    expect(sampleReminder(status({ products: 4, published: true }), t)).toBeNull();
  });
});
