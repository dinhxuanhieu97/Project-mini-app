import { LEGAL_DRAFT_NOTICE, PRIVACY } from '@saas/schema';

/** Chính sách dữ liệu hiện ngay trong Mini App (T6): Zalo cấm mở website ngoài nên không dùng liên kết. */
export function PrivacyScreen({ shopName }: { shopName: string }) {
  return (
    <div className="rt-scroll rt-legal">
      <section className="rt-section">
        <h2>{PRIVACY.title}</h2>
        <p className="blk-note">
          Áp dụng khi bạn đặt hàng, đặt lịch, gửi phản ánh hoặc tra cứu hồ sơ tại {shopName}. Phiên bản {PRIVACY.version}, cập nhật {PRIVACY.updated}.
        </p>
        {PRIVACY.draft && <p className="rt-warn">{LEGAL_DRAFT_NOTICE}</p>}
        <p>{PRIVACY.intro}</p>
      </section>
      {PRIVACY.sections.map((s) => (
        <section key={s.heading} className="rt-section">
          <h2>{s.heading}</h2>
          {s.body.map((p) => (p.startsWith('- ') ? <p key={p} className="rt-legal__item">{p.slice(2)}</p> : <p key={p}>{p}</p>))}
        </section>
      ))}
    </div>
  );
}
