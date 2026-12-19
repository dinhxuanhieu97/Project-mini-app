import { useShop } from '../../../components/layout/Shell';
import { PhonePreview } from '../../builder/components/PhonePreview';

export function ZaloPreviewCard({ runtimeUrl }: { runtimeUrl: string }) {
  const { shop, canEdit } = useShop();
  return (
    <section className="card">
      <h2>Mở cho khách trên Zalo</h2>
      <p className="muted">
        Chưa mở cho khách trên Zalo.{' '}
        {canEdit
          ? 'Bạn có thể tạo mã để xem thử bản nháp đã lưu.'
          : 'Chủ cửa hàng hoặc quản lý tạo được mã xem thử.'}
      </p>
      <p><strong>Bản thử trong Zalo: chưa có</strong></p>
      <p className="muted">Nền tảng đang hoàn tất đăng ký với Zalo. Khi xong, bản thử trong Zalo sẽ hiện ở đây.</p>
      <PhonePreview key={shop.id} runtimeUrl={runtimeUrl} />
    </section>
  );
}
