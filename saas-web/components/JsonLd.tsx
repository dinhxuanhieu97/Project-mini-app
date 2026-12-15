/** Dữ liệu có cấu trúc cho máy tìm kiếm. Chỉ nhận dữ liệu do chính trang này tạo ra. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
