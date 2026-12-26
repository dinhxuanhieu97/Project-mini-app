/** Các trang hệ thống: tin tức, bài viết, ưu đãi, chi tiết dịch vụ, chi nhánh, giới thiệu, cá nhân. */
import type { BuiltinIcon, Link } from '@saas/schema';
import type { ReactNode } from 'react';
import { Media, NewsItem, PromoCard } from './blocks';
import { CONTACT_PRICE, formatVnd, type BlockData } from './data';
import { Icon } from './icons';
import { VoucherTicket } from './voucher';

export const PAGE_COPY = {
  noNews: 'Cửa hàng chưa có tin tức. Bạn quay lại sau nhé.',
  vouchers: 'Mã giảm giá',
  promotions: 'Ưu đãi khác',
  noPromotions: 'Hiện chưa có ưu đãi. Bạn quay lại sau nhé.',
  noBody: 'Bài viết chưa có nội dung.',
  serviceInfo: 'Thông tin dịch vụ',
  duration: 'Thời lượng',
  sessions: 'Số buổi',
  noServiceInfo: 'Chat với cửa hàng để hỏi thêm về dịch vụ này.',
  noBranches: 'Cửa hàng chưa thêm địa chỉ. Chat với cửa hàng để hỏi đường.',
  address: 'Địa chỉ',
  phone: 'Điện thoại',
  hours: 'Giờ mở cửa',
  call: 'Gọi',
  intro: 'Về cửa hàng',
  noIntro: 'Cửa hàng chưa viết giới thiệu.',
  noServices: 'Cửa hàng chưa có dịch vụ nào.',
  book: 'Đặt lịch',
  contact: 'Liên hệ',
  guest: 'Xin chào',
  deviceNote: 'Đơn hàng và lịch hẹn được lưu trên thiết bị này.',
  bookingNote: 'Lịch hẹn được lưu trên thiết bị này.',
} as const;

type News = NonNullable<BlockData['news']>[number];
type Promotion = NonNullable<BlockData['promotions']>[number];
type Service = NonNullable<BlockData['services']>[number];

export function NewsPage({ news, onOpen }: { news: News[]; onOpen: (postId: string) => void }) {
  if (!news.length) return <p className="blk-note blk-page-empty">{PAGE_COPY.noNews}</p>;
  return (
    <div className="blk-list">
      <div className="blk-news blk-news--list">
        {news.map((n) => (
          <NewsItem key={n.id} item={n} onOpen={onOpen} />
        ))}
      </div>
    </div>
  );
}

export function PostDetail({ post }: { post: { title: string; tag?: string; date: string; body?: string; imageUrl?: string } }) {
  return (
    <article className="blk-detail">
      {post.imageUrl && <img className="blk-detail__cover" src={post.imageUrl} alt="" />}
      <div className="blk-detail__block">
        {post.tag && <span className="blk-chip">{post.tag}</span>}
        <h2 className="blk-detail__name">{post.title}</h2>
        <p className="blk-detail__meta">{post.date}</p>
      </div>
      <div className="blk-detail__block">
        <p className={post.body ? 'blk-detail__text' : 'blk-note'}>{post.body || PAGE_COPY.noBody}</p>
      </div>
    </article>
  );
}

/** Mã còn hạn: nội dung có thể đã tải từ lâu nên lọc lại theo giờ của máy. */
export const openVouchers = (vouchers: BlockData['vouchers'], now = Date.now()) => (vouchers ?? []).filter((v) => Date.parse(v.endsAt) > now);

interface PromotionsProps {
  promotions: Promotion[];
  vouchers?: BlockData['vouchers'];
  onNavigate: (link: Link) => void;
  onUseVoucher?: (code: string) => void;
}

export function PromotionsPage({ promotions, vouchers, onNavigate, onUseVoucher }: PromotionsProps) {
  const open = openVouchers(vouchers);
  if (!promotions.length && !open.length) return <p className="blk-note blk-page-empty">{PAGE_COPY.noPromotions}</p>;
  const cards = promotions.length > 0 && (
    <div className="blk-list blk-promos__track blk-promos__track--page">
      {promotions.map((p) => (
        <PromoCard key={p.id} promo={p} withImage onNavigate={onNavigate} />
      ))}
    </div>
  );
  if (!open.length) return cards;
  return (
    <>
      <section className="blk-vouchers" aria-labelledby="vouchers-title">
        <h2 id="vouchers-title" className="blk-heading__title">
          {PAGE_COPY.vouchers}
        </h2>
        {open.map((v) => (
          <VoucherTicket key={v.code} voucher={v} onUse={onUseVoucher} />
        ))}
      </section>
      {cards && <h2 className="blk-heading__title blk-promos__title">{PAGE_COPY.promotions}</h2>}
      {cards}
    </>
  );
}

export function ServiceList({ services, onOpen, onBook }: { services: Service[]; onOpen: (id: string) => void; onBook: (id: string) => void }) {
  if (!services.length) return <p className="blk-note blk-page-empty">{PAGE_COPY.noServices}</p>;
  return (
    <>
      {services.map((s) => {
        const facts = [s.durationMin !== undefined && `${s.durationMin} phút`, s.sessions !== undefined && `${s.sessions} buổi`].filter(Boolean).join(' · ');
        return (
          <section key={s.id} className="rt-section rt-service">
            <button type="button" className="rt-service__open" onClick={() => onOpen(s.id)}>
              <strong>{s.name}</strong>
              {facts && <span className="blk-note">{facts}</span>}
              <span className="rt-service__price">{s.price === undefined ? CONTACT_PRICE : formatVnd(s.price)}</span>
            </button>
            <button type="button" className="blk-button" aria-label={`${PAGE_COPY.book} ${s.name}`} onClick={() => onBook(s.id)}>
              {PAGE_COPY.book}
            </button>
          </section>
        );
      })}
    </>
  );
}

export function ServiceDetail({ service }: { service: Service }) {
  const facts = [
    service.durationMin !== undefined && [PAGE_COPY.duration, `${service.durationMin} phút`],
    service.sessions !== undefined && [PAGE_COPY.sessions, `${service.sessions} buổi`],
  ].filter((f): f is string[] => !!f);
  return (
    <div className="blk-detail">
      <div className="blk-detail__gallery">
        <Media src={service.imageUrl} icon="sparkle" className="blk-detail__image" />
      </div>
      <div className="blk-detail__block">
        <div className="blk-detail__prices">
          <span className="blk-detail__price">{service.price === undefined ? CONTACT_PRICE : formatVnd(service.price)}</span>
          {service.price !== undefined && service.originalPrice !== undefined && service.originalPrice > service.price && (
            <>
              <s className="blk-item__old">{formatVnd(service.originalPrice)}</s>
              <span className="blk-detail__badge">-{Math.round((1 - service.price / service.originalPrice) * 100)}%</span>
            </>
          )}
        </div>
        <h2 className="blk-detail__name">{service.name}</h2>
      </div>
      <div className="blk-detail__block">
        <h3 className="blk-detail__heading">{PAGE_COPY.serviceInfo}</h3>
        {facts.length ? (
          <dl className="blk-facts">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="blk-note">{PAGE_COPY.noServiceInfo}</p>
        )}
      </div>
    </div>
  );
}

/** Dòng gọi điện: chỉ giữ chữ số và dấu + trong liên kết tel. */
function PhoneLine({ phone }: { phone: string }) {
  return (
    <a className="blk-call" href={`tel:${phone.replace(/[^\d+]/g, '')}`} aria-label={`${PAGE_COPY.call} ${phone}`}>
      {phone}
    </a>
  );
}

function Facts({ rows }: { rows: (false | undefined | [string, ReactNode])[] }) {
  return (
    <dl className="blk-facts blk-facts--stack">
      {rows
        .filter((r): r is [string, ReactNode] => !!r)
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

export function BranchesPage({ branches }: { branches: NonNullable<BlockData['branches']> }) {
  if (!branches.length) return <p className="blk-note blk-page-empty">{PAGE_COPY.noBranches}</p>;
  return (
    <div className="blk-detail">
      {branches.map((b) => (
        <section key={b.id} className="blk-detail__block">
          {b.imageUrl && <img className="blk-branch__image" src={b.imageUrl} alt="" loading="lazy" />}
          <h2 className="blk-detail__heading">{b.name}</h2>
          <Facts
            rows={[
              [PAGE_COPY.address, b.address],
              !!b.phone && [PAGE_COPY.phone, <PhoneLine phone={b.phone} />],
              !!b.hours && [PAGE_COPY.hours, b.hours],
            ]}
          />
        </section>
      ))}
    </div>
  );
}

export function AboutPage({ name, profile, children }: { name: string; profile: NonNullable<BlockData['profile']>; children?: ReactNode }) {
  return (
    <div className="blk-detail">
      <div className="blk-detail__block blk-account">
        {profile.logoUrl && <img className="blk-account__avatar blk-account__logo" src={profile.logoUrl} alt="" />}
        <h2 className="blk-detail__name">{name}</h2>
      </div>
      <div className="blk-detail__block">
        <h3 className="blk-detail__heading">{PAGE_COPY.intro}</h3>
        <p className={profile.intro ? 'blk-detail__text' : 'blk-note'}>{profile.intro || PAGE_COPY.noIntro}</p>
      </div>
      {(profile.phone || profile.hours) && (
        <div className="blk-detail__block">
          <h3 className="blk-detail__heading">{PAGE_COPY.contact}</h3>
          <Facts rows={[!!profile.phone && [PAGE_COPY.phone, <PhoneLine phone={profile.phone} />], !!profile.hours && [PAGE_COPY.hours, profile.hours]]} />
        </div>
      )}
      {children}
    </div>
  );
}

export interface MenuItem {
  icon: BuiltinIcon;
  label: string;
  count?: number;
  onClick: () => void;
}

export function MenuList({ items }: { items: MenuItem[] }) {
  return (
    <ul className="blk-menu">
      {items.map((i) => (
        <li key={i.label}>
          <button type="button" onClick={i.onClick}>
            <Icon name={i.icon} size={20} className="blk-menu__icon" />
            <span className="blk-menu__label">{i.label}</span>
            {!!i.count && <span className="blk-menu__count">{i.count}</span>}
            <span aria-hidden="true">›</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export const ACCOUNT_LABELS = {
  orders: 'Đơn hàng và lịch hẹn',
  bookings: 'Lịch hẹn',
  cart: 'Giỏ hàng',
  news: 'Tin tức',
  promotions: 'Ưu đãi',
  about: 'Giới thiệu cửa hàng',
  branches: 'Chi nhánh',
  chat: 'Chat với cửa hàng',
  privacy: 'Chính sách dữ liệu',
  feedback: 'Phản ánh của tôi',
  lookup: 'Tra cứu hồ sơ',
} as const;

export type AccountTarget = Exclude<keyof typeof ACCOUNT_LABELS, 'bookings'>;

/**
 * Menu trang Cá nhân, dùng chung cho Mini App và khung xem trước. `branches`, `orders`, `cart` là số lượng.
 * `feedback`: số phản ánh đã gửi từ máy này; bỏ trống = cơ quan không dùng Phản ánh, không hiện mục (S337).
 * `contactOnly`: shop không nhận đơn, bỏ Giỏ hàng và chỉ nói về lịch hẹn (S508).
 * `lookup`: số hồ sơ đã tra trên máy này; bỏ trống = cơ quan không dùng Tra cứu hồ sơ (S345).
 */
export function accountMenu(x: { news: boolean; promotions: boolean; branches: number; orders: number; cart: number; feedback?: number; lookup?: number; contactOnly?: boolean; open: (target: AccountTarget) => void }): MenuItem[][] {
  const item = (icon: MenuItem['icon'], target: AccountTarget, count?: number): MenuItem => ({ icon, label: ACCOUNT_LABELS[target], count, onClick: () => x.open(target) });
  return [
    [...(x.contactOnly ? [{ ...item('clipboard', 'orders', x.orders), label: ACCOUNT_LABELS.bookings }] : [item('clipboard', 'orders', x.orders), item('cart', 'cart', x.cart)]), ...(x.feedback !== undefined ? [item('chat', 'feedback', x.feedback)] : []), ...(x.lookup !== undefined ? [item('search', 'lookup', x.lookup || undefined)] : [])],
    [...(x.news ? [item('news', 'news')] : []), ...(x.promotions ? [item('percent', 'promotions')] : [])],
    [item('message', 'about'), ...(x.branches ? [item('pin', 'branches', x.branches)] : []), item('chat', 'chat')],
    [item('shield', 'privacy')],
  ];
}

/** Trang Cá nhân khi chưa có đăng nhập Zalo: lối vào đơn hàng, giỏ và thông tin cửa hàng. */
export function AccountPage({ shopName, groups, contactOnly }: { shopName: string; groups: MenuItem[][]; contactOnly?: boolean }) {
  return (
    <div className="blk-detail blk-detail--account">
      <div className="blk-detail__block blk-account">
        <span className="blk-account__avatar" aria-hidden="true">
          <Icon name="user" size={24} />
        </span>
        <div>
          <h2 className="blk-detail__name">{PAGE_COPY.guest}</h2>
          <p className="blk-detail__meta">{shopName}</p>
        </div>
      </div>
      {groups
        .filter((g) => g.length)
        .map((g) => (
          <MenuList key={g[0]!.label} items={g} />
        ))}
      <p className="blk-note blk-account__note">{contactOnly ? PAGE_COPY.bookingNote : PAGE_COPY.deviceNote}</p>
    </div>
  );
}
