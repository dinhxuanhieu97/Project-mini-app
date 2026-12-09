'use client';
import { useState } from 'react';

export interface Release {
  version: number;
  createdAt: string;
  published: boolean;
}

export function History({ releases, disabled, onRollback }: { releases: Release[]; disabled: boolean; onRollback: (version: number) => void }) {
  const [confirm, setConfirm] = useState<number>();
  if (!releases.length) return <div className="card muted">Chưa xuất bản lần nào.</div>;
  return (
    <>
      <p className="muted">Chạy lại một bản cũ chỉ đổi thứ khách đang thấy. Bản nháp bạn đang sửa giữ nguyên.</p>
      <ul className="list">
        {releases.map((r) => (
          <li key={r.version} className="card row">
            <div className="row__body">
              <strong>
                Phiên bản {r.version}
                {r.published && ' · Đang chạy'}
              </strong>
              <small className="muted">{new Date(r.createdAt).toLocaleString('vi-VN')}</small>
            </div>
            {!r.published &&
              !disabled &&
              (confirm === r.version ? (
                <div className="actions">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setConfirm(undefined);
                      onRollback(r.version);
                    }}
                  >
                    Xác nhận chạy bản {r.version}
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => setConfirm(undefined)}>
                    Thôi
                  </button>
                </div>
              ) : (
                <button type="button" className="btn btn--ghost" onClick={() => setConfirm(r.version)}>
                  Chạy lại bản này
                </button>
              ))}
          </li>
        ))}
      </ul>
    </>
  );
}
