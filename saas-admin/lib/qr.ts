import qrcode from 'qrcode-generator';

/** Đường vẽ SVG của mã QR, mỗi ô đen là hình vuông 1x1. Chép từ `saas-shared/blocks/src/qr.tsx` vì ảnh Docker của Admin không có gói đó. */
export function qrModel(text: string) {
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
