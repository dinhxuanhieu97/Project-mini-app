import { MAIL, mailDate, mailTime, mailVnd } from './mail-text';

/** Gọi mọi hàm soạn thư với tham số dễ nhận ra, rồi gom hết chữ. */
const P = { shop: 'SHOP', inviter: 'INVITER', role: 'ADMIN' as const, link: 'LINK', days: 7 };
const all = (l: 'vi' | 'en' | 'zh-CN') => {
  const m = MAIL[l];
  const mails = {
    reset: m.reset('LINK', 30),
    verify: m.verify('LINK', 3),
    changed: m.passwordChanged,
    on: m.twoFactorOn,
    off: m.twoFactorOff,
    linked: m.linked('NCC'),
    unlinked: m.unlinked('NCC'),
    invite: m.invite(P),
    test: m.test,
  };
  const plan = [...(['7d', '1d', 'expired'] as const).map((k) => m.plan.subject[k]('SHOP', 'GOI', 'NGAY')), ...m.plan.expired('SHOP', 'GOI', 'NGAY'), ...m.plan.soon('SHOP', 'GOI', 'NGAY'), m.plan.see, m.plan.footer];
  return { mails, rest: [...plan, m.noReply, m.order.paidSubject('MA', 'TIEN'), m.order.newSubject('MA', 'TIEN'), JSON.stringify([m.order, m.booking, m.feedback])] };
};

describe('Chữ của thư', () => {
  it('tắt xác thực 2 lớp không ngăn chủ cửa hàng chỉnh sửa', () => {
    for (const locale of ['vi', 'en', 'zh-CN'] as const) {
      expect(MAIL[locale].twoFactorOff.text).not.toMatch(/sửa được cửa hàng|edit it until|无法编辑店铺/);
    }
  });

  it('bản tiếng Anh và tiếng Trung không sót tiếng Việt, giữ đủ liên kết, tên và thời hạn', () => {
    const vi = all('vi');
    for (const l of ['en', 'zh-CN'] as const) {
      const t = all(l);
      expect(JSON.stringify(t)).not.toMatch(/[ăâđêôơưĂÂĐÊÔƠƯạ-ỹ]/);
      for (const key of Object.keys(vi.mails) as (keyof typeof vi.mails)[]) {
        const marks = (m: { subject: string; text: string }) => [...new Set(`${m.subject} ${m.text}`.match(/SHOP|INVITER|LINK|NCC|\b\d+\b/g) ?? [])].sort();
        const numbers = l === 'zh-CN' ? marks({ ...t.mails[key], text: t.mails[key].text.replace(/(\d+)/g, ' $1 ') }) : marks(t.mails[key]);
        expect([key, numbers]).toEqual([key, marks(vi.mails[key]).filter((x) => !(key === 'on' || key === 'off') || !/\d/.test(x))]);
      }
      expect(t.rest.length).toBe(vi.rest.length);
    }
  });

  it('ngày giờ luôn là giờ Việt Nam, số tiền theo ngôn ngữ', () => {
    const d = new Date('2026-12-21T18:30:00Z');
    expect((['vi', 'en', 'zh-CN'] as const).map((l) => mailDate(d, l))).toEqual(['22/12/2026', '22/12/2026', '2026/12/22']);
    expect(mailTime(d, 'en')).toBe('22/12/2026, 01:30');
    expect([mailVnd(1500000, 'vi'), mailVnd(1500000, 'en')]).toEqual(['1.500.000đ', '1,500,000đ']);
  });
});
