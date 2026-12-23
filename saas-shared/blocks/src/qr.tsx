/** Dựng mã QR bằng SVG, dùng chung cho Portal và Mini App. Không gọi dịch vụ ngoài. */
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
const QUIET_ZONE = 4;

/** Mã QR vẽ bằng SVG, có sẵn viền trắng để máy quét đọc được. */
export function QrCode({ text, label, className }: { text: string; label: string; className?: string }) {
  const { size, path } = qrModel(text);
  const full = size + QUIET_ZONE * 2;
  return (
    <svg className={className} viewBox={`-${QUIET_ZONE} -${QUIET_ZONE} ${full} ${full}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect x={-QUIET_ZONE} y={-QUIET_ZONE} width={full} height={full} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
