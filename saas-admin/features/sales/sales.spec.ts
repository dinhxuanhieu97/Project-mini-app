import { RequestError } from '../../lib/client';
import { translator } from '../../lib/i18n/messages';
import {
  addonChanges,
  applySavedSection,
  creditToVnd,
  featureChanges,
  freePlanChanges,
  isConflictError,
  isLoweringFreePlan,
  isValidCredit,
  isValidDiscount,
  isValidLimit,
  parseAddonKey,
  parseWhole,
  supportChanges,
  toDraft,
  type SalesSettingsData,
} from './sales-helpers';

describe('sales-helpers', () => {
  it('quy đổi Credit sang đồng và kiểm tra khoảng số hợp lệ', () => {
    expect(creditToVnd(600)).toBe(600000);
    expect(parseWhole('600')).toBe(600);
    expect(parseWhole('12.5')).toBeNaN();
    expect(isValidCredit(1)).toBe(true);
    expect(isValidCredit(1_000_000)).toBe(true);
    expect(isValidCredit(0)).toBe(false);
    expect(isValidCredit(1_000_001)).toBe(false);
    expect(isValidDiscount(0)).toBe(true);
    expect(isValidDiscount(50)).toBe(true);
    expect(isValidDiscount(51)).toBe(false);
  });

  it.each(['products', 'branches', 'storageMb', 'each'] as const)('kiểm tra hạn mức %s', field => {
    const min = { products: 10, branches: 1, storageMb: 2, each: 10 }[field];
    expect(isValidLimit(field, min - 1)).toBe(false);
    expect(isValidLimit(field, min)).toBe(true);
    expect(isValidLimit(field, min + 0.5)).toBe(false);
    expect(isValidLimit(field, NaN)).toBe(false);
    expect(isValidLimit(field, 1_000_000)).toBe(true);
    expect(isValidLimit(field, 1_000_001)).toBe(false);
  });

  it('tạo đúng danh sách cũ → mới cho từng khối', () => {
    expect(
      supportChanges(
        { hotline: '', zalo: '0912345678', email: 'a@b.vn' },
        { hotline: '0909000111', zalo: '0912345678', email: ' a@b.vn ' },
      ),
    ).toEqual([{ kind: 'support', field: 'hotline', before: '', after: '0909000111' }]);

    expect(
      featureChanges(
        10,
        [
          { key: 'members', priceCredit: 600, visible: true },
          { key: 'loyalty', priceCredit: 2400, visible: false },
        ],
        15,
        [
          { key: 'members', priceCredit: 800, visible: true },
          { key: 'loyalty', priceCredit: 2400, visible: true },
        ],
      ),
    ).toEqual([
      { kind: 'discount24', before: 10, after: 15 },
      { kind: 'featurePrice', key: 'members', before: 600, after: 800 },
      { kind: 'featureVisible', key: 'loyalty', before: false, after: true },
    ]);

    expect(
      addonChanges(
        [{ key: 'branch-1', priceCredit: 499, months: 12, active: true }],
        [{ key: 'branch-1', priceCredit: 599, months: 12, active: false }],
      ),
    ).toEqual([
      { kind: 'addonPrice', key: 'branch-1', before: 499, after: 599 },
      { kind: 'addonActive', key: 'branch-1', before: true, after: false },
    ]);

    const prevFree = { products: 500, branches: 50, storageMb: 200, each: 200 };
    expect(freePlanChanges(prevFree, { ...prevFree, products: 100 })).toEqual([
      { kind: 'freePlan', field: 'products', before: 500, after: 100 },
    ]);
    expect(isLoweringFreePlan(prevFree, { ...prevFree, branches: 1 })).toBe(true);
    expect(isLoweringFreePlan(prevFree, { ...prevFree, products: 1000 })).toBe(false);
  });

  it('nhận diện đúng lỗi xung đột 409 SETTINGS_CHANGED và giữ nguyên lỗi mạng', () => {
    expect(isConflictError(new RequestError('conflict', 'SETTINGS_CHANGED'))).toBe(true);
    expect(isConflictError(new RequestError('network'))).toBe(false);
    expect(isConflictError(new Error('offline'))).toBe(false);
    expect(isConflictError(null)).toBe(false);
  });

  it('lưu một khối chỉ cập nhật khối đó, giữ nguyên số đang nhập dở ở các khối khác', () => {
    const initial: SalesSettingsData = {
      version: 3,
      support: { hotline: '', zalo: '', email: '' },
      discount24: 10,
      features: [{ key: 'members', priceCredit: 600, visible: true }],
      addons: [{ key: 'branch-1', priceCredit: 499, months: 12, active: true }],
      freePlan: { products: 500, branches: 50, storageMb: 200, each: 200 },
    };
    const editing = toDraft(initial);
    editing.support.hotline = '0912345678';
    editing.features[0] = { key: 'members', priceCredit: '800', visible: true };
    editing.discount24 = '15';

    const updated: SalesSettingsData = {
      ...initial,
      version: 4,
      support: { hotline: '0912345678', zalo: '', email: '' },
    };
    const afterSave = applySavedSection(editing, updated, 'support');

    expect(afterSave.support.hotline).toBe('0912345678');
    expect(supportChanges(updated.support, afterSave.support)).toEqual([]);
    expect(afterSave.discount24).toBe('15');
    expect(afterSave.features[0]!.priceCredit).toBe('800');
    const pendingFeatures = featureChanges(
      updated.discount24,
      updated.features,
      parseWhole(afterSave.discount24),
      afterSave.features.map((f) => ({ ...f, priceCredit: parseWhole(f.priceCredit) })),
    );
    expect(pendingFeatures).toHaveLength(2);
  });

  it('đọc số từ cả bảy mã tiện ích thật và giữ nguyên mã lạ', () => {
    const cases: [string, 'storage' | 'branch', number, string][] = [
      ['storage-5gb', 'storage', 5, 'Thêm 5 GB dung lượng'],
      ['storage-20gb', 'storage', 20, 'Thêm 20 GB dung lượng'],
      ['storage-30gb', 'storage', 30, 'Thêm 30 GB dung lượng'],
      ['storage-100gb', 'storage', 100, 'Thêm 100 GB dung lượng'],
      ['branch-1', 'branch', 1, 'Thêm 1 chi nhánh'],
      ['branch-5', 'branch', 5, 'Thêm 5 chi nhánh'],
      ['branch-20', 'branch', 20, 'Thêm 20 chi nhánh'],
    ];
    const tVi = translator('vi');
    for (const [key, kind, count, label] of cases) {
      expect(parseAddonKey(key)).toEqual({ kind, count });
      expect(tVi(kind === 'storage' ? 'sales.addons.storageName' : 'sales.addons.branchName', { count })).toBe(label);
    }
    expect(parseAddonKey('custom-addon')).toBeNull();
    expect(parseAddonKey('storage-abcgb')).toBeNull();
  });
});
