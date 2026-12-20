import { QrCode } from './QrCode';

/** Khung hướng dẫn mở cửa hàng bằng mã QR: bên trái là tên và các bước, bên phải là mã. */
export function ScanGuide({ name, url, titleId }: { name: string; url: string; titleId?: string }) {
  return (
    <div className="scan-guide">
      <div className="scan-guide__info">
        <div className="scan-guide__shop">
          <span className="scan-guide__logo" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
          <div>
            <h2 id={titleId}>{name}</h2>
            <p className="muted">Đã xuất bản. Bản web đã cập nhật.</p>
          </div>
        </div>
        <h3>Quét mã để mở cửa hàng trên điện thoại</h3>
        <ol>
          <li><strong>Mở ứng dụng Zalo</strong> trên điện thoại</li>
          <li>Bấm vào <strong>biểu tượng QR</strong> ở đầu màn hình</li>
          <li><strong>Quét mã QR</strong> trên màn hình này</li>
        </ol>
        <p className="muted">Cửa hàng chưa mở trên Zalo Mini App, nên mã này mở bản web.</p>
      </div>
      <figure className="scan-guide__panel">
        <div className="scan-guide__card">
          <QrCode className="scan-guide__qr" text={url} label={`Mã QR mở bản web của ${name}`} />
          <figcaption>Quét QR để mở bản web</figcaption>
        </div>
      </figure>
    </div>
  );
}
