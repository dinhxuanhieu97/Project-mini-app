'use client';

/** Trang đỡ lỗi (S483). Tải lại cả trang chứ không chỉ vẽ lại: sau một lần deploy, mã cũ trong tab không còn trên máy chủ. */
export function CrashNotice({ title, body, retry }: { title: string; body: string; retry: string }) {
  return (
    <div className="card stack" role="alert">
      <h1>{title}</h1>
      <p>{body}</p>
      <div>
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          {retry}
        </button>
      </div>
    </div>
  );
}
