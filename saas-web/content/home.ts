import { fill } from './i18n/fill';
import type { Locale } from './i18n/locales';
import type { Dictionary } from './i18n';
import { addonCatalog, freeQuota, vnd } from './pricing';

export const phoneSlugs = ['spa', 'fnb', 'sieu-thi-mini'];
export const dataIcons = ['bank', 'receipt', 'shield', 'calendar', 'users'] as const;
export const deviceIcons = ['monitor', 'phone'] as const;

type Plans = Dictionary['plans'];

export function addonPlan(kind: 'storage' | 'branch', plans: Plans, locale: Locale, catalog = addonCatalog) {
  const group = catalog.filter((item) => item.key.startsWith(`${kind}-`)).sort((a, b) => a.credit - b.credit);
  const n = kind === 'storage' ? freeQuota.storage : freeQuota.branches;
  return {
    title: plans[kind].title,
    body: fill(plans[kind].body, { n }),
    price: vnd(group[0]!.credit, locale),
    items: group.map(({ n, credit }) => {
      const label = kind === 'branch' && n === 1 ? plans.addonNames.oneBranch : plans.addonNames[kind];
      return { name: fill(label, { n }), price: vnd(credit, locale) };
    }),
  };
}

export function freeItems(plans: Plans) {
  return (Object.keys(freeQuota) as (keyof typeof freeQuota)[]).map((key) => fill(plans.free.limits[key], { n: freeQuota[key] }));
}

export type Voice = { quote: string; name: string; shop: string; photo: string };
/** Chỉ lời khách thật, đã được khách đồng ý. Rỗng thì bản build không có khu này. */
export const voices: Voice[] = [];

const pexels = (id: number) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=168&h=168`;

/** Lời và người TỰ ĐẶT để xem bố cục, chỉ hiện ở bản dev (chủ dự án bỏ nhãn 29/12), bản build tự ẩn. Không chuyển sang `voices`. */
export const sampleVoices: Voice[] = [
  { quote: 'Tôi chọn mẫu spa rồi thay ảnh và bảng giá của tiệm. Khách tự chọn giờ trống để đặt, tôi đỡ phải trả lời từng tin nhắn hỏi lịch.', name: 'Nguyễn Thị Lan Anh', shop: 'Chủ tiệm spa, Đà Nẵng', photo: pexels(8788808) },
  { quote: 'Khách quét mã VietQR là đơn tự chuyển sang đã thanh toán. Giờ trưa đông, tôi không phải mở app ngân hàng ra dò từng khoản nữa.', name: 'Trần Quốc Bảo', shop: 'Chủ quán cơm, TP. Hồ Chí Minh', photo: pexels(34091237) },
  { quote: 'Danh sách hàng tôi có sẵn trong Excel, đưa lên một lần là xong. Phần còn lại chỉ là thêm ảnh cho đẹp.', name: 'Lê Thu Hà', shop: 'Cửa hàng thời trang, Hà Nội', photo: pexels(10919534) },
  { quote: 'Tôi không rành máy tính, nhưng kéo thả các khối và xem thử ngay bên cạnh thì làm được. Sai thì quay lại bản trước.', name: 'Phạm Văn Dũng', shop: 'Siêu thị mini, Cần Thơ', photo: pexels(4584496) },
  { quote: 'Tôi hay đi lấy hàng nên xem đơn trên điện thoại là chính. Nhân viên ở tiệm có tài khoản riêng để xử lý đơn.', name: 'Võ Ngọc Mai', shop: 'Shop mỹ phẩm, Nha Trang', photo: pexels(7780946) },
  { quote: 'Lúc đầu dùng gói miễn phí để thử. Đủ sản phẩm, đủ đặt lịch, chưa phải mua thêm gì mà vẫn chạy được.', name: 'Hoàng Minh Tuấn', shop: 'Tiệm cắt tóc, Hải Phòng', photo: pexels(5384445) },
];
