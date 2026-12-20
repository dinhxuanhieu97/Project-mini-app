import { qrModel } from '../../lib/qr';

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
