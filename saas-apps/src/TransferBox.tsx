import { formatVnd } from '@saas/blocks';
import type { TransferInfo } from '@saas/schema';
import { useState } from 'react';
import { CART_COPY } from './shop-copy';

/** Mã QR và thông tin chuyển khoản của một đơn còn thiếu tiền. Ảnh QR hỏng thì vẫn còn đủ chữ để chuyển tay. */
export function TransferBox({ transfer }: { transfer: TransferInfo }) {
  const [copied, setCopied] = useState<string>();
  const copy = (key: string, value: string) =>
    navigator.clipboard?.writeText(value).then(
      () => setCopied(key),
      () => undefined,
    );
  const row = (label: string, shown: string, value?: string) => (
    <div className="rt-transfer__row">
      <span>{label}</span>
      <strong>{shown}</strong>
      {value && (
        <button type="button" onClick={() => void copy(label, value)} aria-label={`${CART_COPY.copy} ${label.toLowerCase()}`}>
          {copied === label ? CART_COPY.copied : CART_COPY.copy}
        </button>
      )}
    </div>
  );
  return (
    <div className="rt-transfer">
      <h2>{CART_COPY.transferTitle}</h2>
      <p className="blk-note">{CART_COPY.transferHint}</p>
      <img src={transfer.qrImageUrl} alt={CART_COPY.qrAlt} width={220} height={220} referrerPolicy="no-referrer" />
      {row(CART_COPY.bankName, transfer.bankCode)}
      {row(CART_COPY.accountNumber, transfer.accountNumber, transfer.accountNumber)}
      {row(CART_COPY.accountName, transfer.accountName)}
      {row(CART_COPY.amount, formatVnd(transfer.amount), String(transfer.amount))}
      {row(CART_COPY.content, transfer.content, transfer.content)}
      <p className="blk-note">{CART_COPY.transferWait}</p>
    </div>
  );
}
