import type { Metadata } from 'next';
import { Cta } from '../../components/Cta';
import { PriceTable } from '../../components/PriceTable';
import { freeLimits } from '../../content/pricing';
import { portal } from '../../content/site';

export const metadata: Metadata = { title: 'Bảng giá' };

export default function Pricing() {
  return (
    <>
      <section className="section">
        <div className="wrap narrow">
          <h1>Bảng giá</h1>
          <p className="lead">Bắt đầu miễn phí. Chỉ trả thêm khi cần nhiều dung lượng hoặc chi nhánh hơn.</p>
          <div className="card plan">
            <h2>Miễn phí</h2>
            <p className="plan__price">0đ</p>
            <dl className="limits">
              {freeLimits.map((l) => (
                <div key={l.label}>
                  <dt>{l.label}</dt>
                  <dd>{l.value}</dd>
                </div>
              ))}
            </dl>
            <a className="btn" href={portal.register}>
              Tạo cửa hàng
            </a>
          </div>
          <h2>Tiện ích mua thêm</h2>
          <div className="card">
            <PriceTable />
          </div>
          <h2>Thanh toán bằng Credit</h2>
          <p>1 Credit = 1.000đ. Bạn chuyển khoản vào tài khoản của nền tảng kèm mã nạp của cửa hàng, Credit được cộng vào ví và mỗi lần nạp được lập hóa đơn. Mỗi tiện ích có hiệu lực 12 tháng từ lúc mua.</p>
        </div>
      </section>
      <Cta />
    </>
  );
}
