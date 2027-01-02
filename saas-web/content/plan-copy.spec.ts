import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { en } from './i18n/en';
import { vi } from './i18n/vi';
import { zhCN } from './i18n/zh-CN';
import { features } from './features';
import { guides } from './guides';
import { faq } from './faq';

it.each([
  ['vi', vi, /Thành viên.*ví điện tử.*bán riêng/, /chưa nhận nạp Credit bằng tiền thật/],
  ['en', en, /Team member.*e-wallet.*sold separately/, /do not accept real money/],
  ['zh-CN', zhCN, /成员.*电子钱包.*单独购买/, /暂不接受.*充值 Credit/],
] as const)('%s nêu rõ tính năng bán riêng và giới hạn nạp tiền', (locale, web, separate, trial) => {
  const portal = JSON.parse(readFileSync(join(__dirname, '../../saas-portal/messages', locale, 'home.json'), 'utf8'));
  for (const body of [web.plans.body, portal.plan.body]) {
    expect(body).toMatch(separate);
    expect(body).not.toMatch(/mọi tính năng|every feature|包含全部功能/i);
  }
  expect(web.faq.items.some(({ a }) => trial.test(a))).toBe(true);
  expect(portal.faq.price.a).toMatch(trial);
});

it('bảng giá, hướng dẫn và FAQ không mời chuyển tiền hoặc hứa lập hóa đơn khi thử nghiệm', () => {
  expect(JSON.stringify(features)).not.toMatch(/Thành viên|ví điện tử/);
  const page = readFileSync(join(__dirname, '../app/(vi)/bang-gia/page.tsx'), 'utf8');
  const guide = guides.find(({ slug }) => slug === 'credit-va-tien-ich');
  for (const copy of [page, JSON.stringify(guide), JSON.stringify(faq)]) {
    expect(copy).toContain('chưa nhận nạp Credit bằng tiền thật');
    expect(copy).toContain('hoàn tiền, hóa đơn và thuế');
    expect(copy).not.toMatch(/mỗi lần nạp được lập|chuyển khoản đúng nội dung|chuyển khoản để nạp/i);
  }
});
