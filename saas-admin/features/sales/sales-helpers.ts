export type SalesSupport = {
  hotline: string;
  zalo: string;
  email: string;
};

export type SalesFeatureItem = {
  key: string;
  priceCredit: number;
  visible: boolean;
};

export type SalesAddonItem = {
  key: string;
  priceCredit: number;
  months: number;
  active: boolean;
};

export type SalesFreePlan = {
  products: number;
  branches: number;
  storageMb: number;
  each: number;
};

export type SalesSettingsData = {
  version: number;
  support: SalesSupport;
  discount24: number;
  features: SalesFeatureItem[];
  addons: SalesAddonItem[];
  freePlan: SalesFreePlan;
};

export type SalesSection = 'support' | 'features' | 'addons' | 'free-plan';

export type DraftSupport = Record<keyof SalesSupport, string>;
export type DraftFeature = { key: string; priceCredit: string; visible: boolean };
export type DraftAddon = { key: string; priceCredit: string; months: number; active: boolean };
export type DraftFreePlan = Record<keyof SalesFreePlan, string>;

export type SalesDraft = {
  support: DraftSupport;
  discount24: string;
  features: DraftFeature[];
  addons: DraftAddon[];
  freePlan: DraftFreePlan;
};

export const toDraft = (data: SalesSettingsData): SalesDraft => ({
  support: {
    hotline: data.support.hotline ?? '',
    zalo: data.support.zalo ?? '',
    email: data.support.email ?? '',
  },
  discount24: String(data.discount24),
  features: data.features.map((f) => ({ key: f.key, priceCredit: String(f.priceCredit), visible: f.visible })),
  addons: data.addons.map((a) => ({ key: a.key, priceCredit: String(a.priceCredit), months: a.months, active: a.active })),
  freePlan: {
    products: String(data.freePlan.products),
    branches: String(data.freePlan.branches),
    storageMb: String(data.freePlan.storageMb),
    each: String(data.freePlan.each),
  },
});

export function applySavedSection(prev: SalesDraft, updated: SalesSettingsData, section: SalesSection): SalesDraft {
  const next = toDraft(updated);
  switch (section) {
    case 'support':
      return { ...prev, support: next.support };
    case 'features':
      return { ...prev, discount24: next.discount24, features: next.features };
    case 'addons':
      return { ...prev, addons: next.addons };
    case 'free-plan':
      return { ...prev, freePlan: next.freePlan };
  }
}

export function parseAddonKey(key: string): { kind: 'storage' | 'branch'; count: number } | null {
  const storage = /^storage-(\d+)gb$/.exec(key);
  if (storage) return { kind: 'storage', count: Number.parseInt(storage[1]!, 10) };
  const branch = /^branch-(\d+)$/.exec(key);
  if (branch) return { kind: 'branch', count: Number.parseInt(branch[1]!, 10) };
  return null;
}

export const VND_PER_CREDIT = 1000;
export const MIN_PRICE_CREDIT = 1;
export const MAX_PRICE_CREDIT = 1_000_000;
export const FREE_PLAN_MIN: SalesFreePlan = { products: 10, branches: 1, storageMb: 2, each: 10 };
export const FREE_PLAN_FIELDS = Object.keys(FREE_PLAN_MIN) as (keyof SalesFreePlan)[];
export const MAX_LIMIT = 1_000_000;
export const MIN_DISCOUNT = 0;
export const MAX_DISCOUNT = 50;

export const creditToVnd = (credit: number) => (Number.isFinite(credit) ? credit * VND_PER_CREDIT : 0);

export const parseWhole = (raw: string): number => {
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) return Number.NaN;
  return Number.parseInt(trimmed, 10);
};

export const isValidCredit = (n: number) => Number.isInteger(n) && n >= MIN_PRICE_CREDIT && n <= MAX_PRICE_CREDIT;
export const isValidDiscount = (n: number) => Number.isInteger(n) && n >= MIN_DISCOUNT && n <= MAX_DISCOUNT;
export const isValidLimit = (field: keyof SalesFreePlan, n: number) =>
  Number.isInteger(n) && n >= FREE_PLAN_MIN[field] && n <= MAX_LIMIT;

export const isConflictError = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && 'code' in err && (err as { code?: unknown }).code === 'SETTINGS_CHANGED';

export type ChangeEntry =
  | { kind: 'support'; field: keyof SalesSupport; before: string; after: string }
  | { kind: 'discount24'; before: number; after: number }
  | { kind: 'featurePrice'; key: string; before: number; after: number }
  | { kind: 'featureVisible'; key: string; before: boolean; after: boolean }
  | { kind: 'addonPrice'; key: string; before: number; after: number }
  | { kind: 'addonActive'; key: string; before: boolean; after: boolean }
  | { kind: 'freePlan'; field: keyof SalesFreePlan; before: number; after: number };

const clean = (s: string) => s.trim();

export function supportChanges(prev: SalesSupport, next: SalesSupport): ChangeEntry[] {
  const keys: (keyof SalesSupport)[] = ['hotline', 'zalo', 'email'];
  return keys
    .filter((k) => clean(prev[k]) !== clean(next[k]))
    .map((field) => ({ kind: 'support', field, before: clean(prev[field]), after: clean(next[field]) }));
}

export function featureChanges(
  prevDiscount: number,
  prevItems: SalesFeatureItem[],
  nextDiscount: number,
  nextItems: SalesFeatureItem[],
): ChangeEntry[] {
  const list: ChangeEntry[] = [];
  if (prevDiscount !== nextDiscount) list.push({ kind: 'discount24', before: prevDiscount, after: nextDiscount });
  for (const prev of prevItems) {
    const next = nextItems.find((item) => item.key === prev.key);
    if (!next) continue;
    if (prev.priceCredit !== next.priceCredit) {
      list.push({ kind: 'featurePrice', key: prev.key, before: prev.priceCredit, after: next.priceCredit });
    }
    if (prev.visible !== next.visible) {
      list.push({ kind: 'featureVisible', key: prev.key, before: prev.visible, after: next.visible });
    }
  }
  return list;
}

export function addonChanges(prevItems: SalesAddonItem[], nextItems: SalesAddonItem[]): ChangeEntry[] {
  const list: ChangeEntry[] = [];
  for (const prev of prevItems) {
    const next = nextItems.find((item) => item.key === prev.key);
    if (!next) continue;
    if (prev.priceCredit !== next.priceCredit) {
      list.push({ kind: 'addonPrice', key: prev.key, before: prev.priceCredit, after: next.priceCredit });
    }
    if (prev.active !== next.active) {
      list.push({ kind: 'addonActive', key: prev.key, before: prev.active, after: next.active });
    }
  }
  return list;
}

export function freePlanChanges(prev: SalesFreePlan, next: SalesFreePlan): ChangeEntry[] {
  return FREE_PLAN_FIELDS
    .filter((k) => prev[k] !== next[k])
    .map((field) => ({ kind: 'freePlan', field, before: prev[field], after: next[field] }));
}

export function isLoweringFreePlan(prev: SalesFreePlan, next: SalesFreePlan): boolean {
  return FREE_PLAN_FIELDS.some((k) => Number.isFinite(next[k]) && next[k] < prev[k]);
}
