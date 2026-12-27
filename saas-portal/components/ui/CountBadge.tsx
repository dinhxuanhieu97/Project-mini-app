import { badgeText } from '../../features/alerts/lib/notifications';

/**
 * Huy hiệu số đếm dùng chung cho chuông thông báo và menu bên trái. 0 thì ẩn, từ 100 trở lên hiện `99+`.
 * Chỉ để nhìn: chữ cho trình đọc màn hình nằm ở `aria-label` của nút hoặc liên kết chứa nó.
 */
export function CountBadge({ count, className }: { count: number; className: string }) {
  if (count <= 0) return null;
  return (
    <span className={className} aria-hidden="true">
      {badgeText(count)}
    </span>
  );
}
