'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { previewDishes, previewPrice } from '../content/order-preview';
import { Icon } from './Icon';

const benefits = [
  { icon: 'palette', title: 'Dựng bằng kéo thả', text: 'Đổi màu, thêm logo và xem trước giao diện trên điện thoại.', href: '/trinh-dung', link: 'Xem trình dựng' },
  { icon: 'calendar', title: 'Đặt lịch theo giờ trống', text: 'Khách chọn giờ còn chỗ theo dịch vụ và nhân viên.', href: '/nganh/spa', link: 'Xem mẫu đặt lịch' },
] as const;

/** Ba món đầu của mẫu Bếp Góc Phố cho giỏ thử. */
const cartDishes = previewDishes.slice(0, 3);

/** Trạng thái đơn theo BR-011, chữ giống `ORDER_STATUS_LABELS` trong @saas/schema. */
const orderStatuses = ['Chờ xác nhận', 'Đã xác nhận', 'Đang giao', 'Hoàn thành'] as const;

export function HomeBenefits() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  // Ảnh món chỉ tải khi lưới sắp vào màn, không tranh băng thông với ảnh đầu trang.
  const section = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = section.current;
    if (!el || !('IntersectionObserver' in window)) return setNear(true);
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setNear(true);
        io.disconnect();
      }
    }, { rootMargin: '300px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const items = cartDishes.reduce((sum, dish) => sum + (counts[dish.id] ?? 0), 0);
  const total = cartDishes.reduce((sum, dish) => sum + (counts[dish.id] ?? 0) * dish.price, 0);
  const change = (id: string, step: number) => setCounts((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + step) }));

  return (
    <section className="section home-benefits" id="tinh-nang" aria-labelledby="loi-ich" ref={section}>
      <div className="wrap">
        <h2 id="loi-ich">Cửa hàng cần gì để bắt đầu?</h2>
        <div className="home-bento">
          <article className="home-cart">
            <div>
              <h3>Cho khách tự chọn món</h3>
              <p>Bấm thêm hoặc bớt món để thấy giỏ hàng và tổng tiền đổi ngay, như khách thấy trong Mini App.</p>
            </div>
            <div className="home-cart__demo">
              <div className="home-cart__heading"><Icon name="receipt" size={22} /> Giỏ hàng thử · Bếp Góc Phố</div>
              <ul className="home-cart__list">
                {cartDishes.map((dish) => {
                  const count = counts[dish.id] ?? 0;
                  return (
                    <li key={dish.id} className="home-cart__row" data-picked={count > 0 || undefined}>
                      {near ? <img src={dish.image} alt="" width={160} height={160} decoding="async" /> : <span className="home-cart__thumb" aria-hidden="true" />}
                      <span className="home-cart__name">
                        <strong>{dish.name}</strong>
                        <span>{previewPrice(dish.price)}</span>
                      </span>
                      <span className="home-cart__controls">
                        <button type="button" aria-label={`Bớt một ${dish.name}`} disabled={count === 0} onClick={() => change(dish.id, -1)}>−</button>
                        <span aria-hidden="true">{count}</span>
                        <button type="button" aria-label={`Thêm một ${dish.name}`} disabled={count >= 9} onClick={() => change(dish.id, 1)}>+</button>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="home-cart__total" role="status">
                {items === 0 ? (
                  <span>Giỏ đang trống</span>
                ) : (
                  <>
                    <span>{items} món trong giỏ</span>
                    {/* Đổi key để chạy lại hiệu ứng mỗi lần tổng tiền đổi. */}
                    <strong key={total}>{previewPrice(total)}</strong>
                  </>
                )}
              </div>
            </div>
          </article>
          {benefits.map((item) => (
            <article className="home-benefit" key={item.href}>
              <span className="home-benefit__icon"><Icon name={item.icon} size={24} /></span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
              <Link href={item.href}>{item.link} <Icon name="arrow" size={17} /></Link>
            </article>
          ))}
          <article className="home-benefit home-orders">
            <div>
              <span className="home-benefit__icon"><Icon name="bell" size={24} /></span>
              <h3>Theo dõi đơn và lịch hẹn</h3>
              <p>Đơn mới hiện trong trang quản trị. Bạn đổi trạng thái để biết đơn đang ở bước nào.</p>
              <Link href="/quan-tri">Xem trang quản trị <Icon name="arrow" size={17} /></Link>
            </div>
            <ol className="home-status" aria-label="Các trạng thái của một đơn hàng">
              {orderStatuses.map((label, index) => (
                <li key={label}>
                  <span className="home-status__dot" aria-hidden="true">{index < orderStatuses.length - 1 ? index + 1 : <Icon name="check" size={14} />}</span>
                  {label}
                </li>
              ))}
            </ol>
          </article>
        </div>
      </div>
    </section>
  );
}
