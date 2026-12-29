import type { PlansView } from './plans';

/** Vừa mua xong một món: đủ để vẽ hộp chúc mừng. */
export interface Bought {
  key: string;
  name: string;
  grantedUntil: string;
}

const DAY = 86_400_000;

/**
 * Món vừa mua là gói thì trả tên gói, mức dùng và cho biết là gia hạn hay mua mới; tiện ích thì null.
 * Gia hạn = hạn mới xa hơn đúng số tháng vừa mua, tức là phần ngày còn lại được cộng nối.
 */
export function boughtPlan(b: Bought, view: PlansView | undefined, now: Date): { plan: PlansView['plans'][number]; renewed: boolean } | null {
  const option = view?.options.find((o) => o.key === b.key);
  const plan = option && view!.plans.find((p) => p.key === option.planKey);
  if (!plan) return null;
  const fresh = new Date(now);
  fresh.setMonth(fresh.getMonth() + option.months);
  return { plan, renewed: new Date(b.grantedUntil).getTime() - fresh.getTime() > DAY };
}
