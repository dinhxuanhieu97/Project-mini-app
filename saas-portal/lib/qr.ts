/** Dựng mã QR (dùng chung: xem trước Mini App, thiết lập 2FA). */
import qrcode from 'qrcode-generator';

export interface QrModel {
  size: number;
  /** Đường vẽ SVG: mỗi ô đen là một hình vuông 1x1 trong hệ tọa độ `size`. */
  path: string;
}

/** Dựng mã QR thành đường SVG. Không dùng innerHTML: chỉ ra số liệu thuần. */
export function qrModel(text: string): QrModel {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  }
  return { size, path };
}
