import type { Metadata } from 'next';
import Link from 'next/link';
import { Steps } from '../../../components/Cards';
import { Cta } from '../../../components/Cta';
import { FaqList } from '../../../components/FaqList';
import { Icon } from '../../../components/Icon';
import { PageHead } from '../../../components/PageHead';
import { faq } from '../../../content/faq';
import { features } from '../../../content/features';
import { addons, freeLimits, vnd } from '../../../content/pricing';
import { portal } from '../../../content/site';

export const metadata: Metadata = { title: 'Bảng giá tạo Mini App', description: 'Bắt đầu với gói Miễn phí, cần thêm dung lượng hoặc chi nhánh thì mua riêng phần đó. Xem bảng giá tạo Mini App bán hàng và đặt lịch.' };

const groups = [
  { title: 'Thêm dung lượng ảnh', body: 'Khi ảnh sản phẩm vượt 200 MB có sẵn.', icon: 'cloud', items: addons.filter((a) => a.key.startsWith('storage-')) },
  { title: 'Thêm chi nhánh', body: 'Khi cần nhiều hơn 50 chi nhánh có sẵn.', icon: 'store', items: addons.filter((a) => a.key.startsWith('branch-')) },
] as const;

const pay = [
  { title: 'Nạp Credit', body: '1 Credit = 1.000đ. Chuyển khoản đúng nội dung ghi ở trang Ví Credit.' },
  { title: 'Chọn tiện ích', body: 'Mở Kho tiện ích và mua đúng phần đang thiếu.' },
  { title: 'Dùng 12 tháng', body: 'Tính từ lúc mua. Mỗi lần nạp được lập hóa đơn.' },
];

export default function Pricing() {
  return (
    <>
      <PageHead current="Bảng giá" title="Bắt đầu miễn phí, thiếu gì mua nấy" lead="Mọi tính năng đều có trong gói Miễn phí. Chỉ trả thêm khi cần nhiều dung lượng hoặc chi nhánh hơn." />
      <section className="section">
        <div className="wrap plan">
          <div className="plan__main">
            <h2>Gói Miễn phí</h2>
            <p className="plan__price">0đ</p>
            <a className="btn btn--light" href={portal.register}>
              Tạo cửa hàng miễn phí
            </a>
            <dl className="limits">
              {freeLimits.map((l) => (
                <div key={l.label}>
                  <dt>{l.label}</dt>
                  <dd>{l.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="plan__side">
            <h3>Có sẵn trong gói</h3>
            <ul className="ticks">
              {features.map((f) => (
                <li key={f.title}>
                  <Icon name="check" size={20} />
                  <span>
                    <strong>{f.title}</strong>
                    {f.body}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
      <section className="section band">
        <div className="wrap">
          <h2>Mua thêm khi cần</h2>
          <div className="cards cards--2">
            {groups.map((g) => (
              <article key={g.title} className="card">
                <span className="badge">
                  <Icon name={g.icon} />
                </span>
                <h3 className="card__title">{g.title}</h3>
                <p>{g.body}</p>
                <dl className="limits">
                  {g.items.map((a) => (
                    <div key={a.key}>
                      <dt>{a.name}</dt>
                      <dd>{vnd(a.credit)}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            ))}
          </div>
          <p className="note">Giá cho 12 tháng sử dụng.</p>
        </div>
      </section>
      <section className="section">
        <div className="wrap">
          <h2>Cách thanh toán</h2>
          <Steps items={pay} />
        </div>
      </section>
      <section className="section band">
        <div className="wrap narrow">
          <h2>Câu hỏi về chi phí</h2>
          <FaqList items={faq.filter((f) => f.group === 'Chi phí')} />
          <p>
            <Link className="more" href="/faq">
              Xem tất cả câu hỏi
            </Link>
          </p>
        </div>
      </section>
      <Cta />
    </>
  );
}
