export { qrModel, type QrModel } from '../../../lib/qr';

/** Địa chỉ localhost không mở được từ điện thoại: cần báo trước khi chủ shop mất công quét. */
export function isLocalUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost');
  } catch {
    return false;
  }
}

export function previewLink(runtimeUrl: string, merchantId: string, token: string): string {
  return `${runtimeUrl.replace(/\/$/, '')}/?merchantId=${encodeURIComponent(merchantId)}&preview=${encodeURIComponent(token)}`;
}
