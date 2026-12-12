import { portal } from '../content/site';

export function Cta() {
  return (
    <section className="cta">
      <div className="wrap">
        <h2>Dựng thử cửa hàng của bạn</h2>
        <p>Tạo tài khoản, chọn mẫu theo ngành và xem kết quả ngay trên điện thoại.</p>
        <div className="actions actions--center">
          <a className="btn btn--light" href={portal.register}>
            Tạo cửa hàng miễn phí
          </a>
          <a className="btn btn--outline-light" href={portal.templates}>
            Xem kho mẫu
          </a>
        </div>
      </div>
    </section>
  );
}
