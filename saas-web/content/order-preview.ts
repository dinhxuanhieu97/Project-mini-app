import { shotUrl } from './shot-url';

// Tên món, giá và ảnh lấy từ catalog và credits ảnh của mẫu fnb trong saas-api/src/templates.
export const previewDishes = [
  { id: 'com-ga', name: 'Cơm gà nướng mật ong', price: 55000, image: shotUrl('fnb-com-ga.webp') },
  { id: 'bun-bo', name: 'Bún bò đặc biệt', price: 60000, image: shotUrl('fnb-bun-bo.webp') },
  { id: 'tra-dao', name: 'Trà đào cam sả', price: 35000, image: shotUrl('fnb-tra-dao.webp') },
  { id: 'nem-ran', name: 'Nem rán giòn', price: 45000, image: shotUrl('fnb-nem-ran.webp') },
] as const;

export type PreviewDish = (typeof previewDishes)[number];

const wholeDong = new Intl.NumberFormat('vi-VN');

export function previewPrice(price: number) {
  return `${wholeDong.format(price)} đ`;
}
