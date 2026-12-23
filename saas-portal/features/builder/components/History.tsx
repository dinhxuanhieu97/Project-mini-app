'use client';
import type { Release } from '../lib/releases';
import { viFormat } from '../../../lib/i18n/format';

export function History({ releases, disabled, onRollback }: { releases: Release[]; disabled: boolean; onRollback: (version: number) => void }) {
  if (!releases.length) return <div className="card muted">Chưa xuất bản lần nào.</div>;
  return (
    <>
      <p className="muted">Bạn có thể dùng lại một phiên bản cũ. Bản nháp đang sửa giữ nguyên.</p>
      <ul className="list">
        {releases.map((r) => (
          <li key={r.version} className="card row">
            <div className="row__body">
              <strong>
                Phiên bản {r.version}
                {r.published && ' · Đang dùng'}
              </strong>
              <small className="muted">{viFormat.dateTime(r.createdAt)}</small>
            </div>
            {!r.published && !disabled && (
              <button type="button" className="btn btn--ghost" onClick={() => onRollback(r.version)}>
                Khôi phục phiên bản {r.version}
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
