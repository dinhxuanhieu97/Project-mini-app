import Link from 'next/link';
import type { ReactNode } from 'react';
import { LEGAL_DRAFT_NOTICE, type LegalDoc } from '@saas/schema';
import { ProductBrand } from './ProductBrand';

/** Trang công khai hiển thị một văn bản pháp lý (T6). Nội dung lấy từ `@saas/schema` legal.ts. */
export function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <div className="center">
      <article className="card legal">
        <ProductBrand />
        <h1>{doc.title}</h1>
        <p className="muted">
          Phiên bản {doc.version}, cập nhật {doc.updated}
        </p>
        {doc.draft && (
          <div className="alert alert--warn" role="note">
            {LEGAL_DRAFT_NOTICE}
          </div>
        )}
        <p>{doc.intro}</p>
        {doc.sections.map((s) => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            <LegalBody body={s.body} />
          </section>
        ))}
        <p className="legal__links">
          <Link href="/dieu-khoan">Điều khoản dịch vụ</Link> · <Link href="/chinh-sach-du-lieu">Chính sách dữ liệu</Link> · <Link href="/login">Đăng nhập</Link>
        </p>
      </article>
    </div>
  );
}

/** Đoạn bắt đầu bằng "- " gom thành danh sách gạch đầu dòng. */
function LegalBody({ body }: { body: string[] }) {
  const out: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(<ul key={out.length}>{list.map((t) => <li key={t}>{t}</li>)}</ul>);
    list = [];
  };
  for (const p of body) {
    if (p.startsWith('- ')) list.push(p.slice(2));
    else {
      flush();
      out.push(<p key={out.length}>{p}</p>);
    }
  }
  flush();
  return <>{out}</>;
}

/** Câu đồng ý dưới nút đăng ký. */
export function LegalNotice({ action = 'đăng ký' }: { action?: string }) {
  return (
    <p className="muted legal-notice">
      Bằng việc {action}, bạn đồng ý với <Link href="/dieu-khoan">Điều khoản dịch vụ</Link> và <Link href="/chinh-sach-du-lieu">Chính sách dữ liệu</Link>.
    </p>
  );
}
