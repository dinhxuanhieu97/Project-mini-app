export default function Loading() {
  return (
    <div className="g-detail" aria-busy="true" aria-label="Đang tải mẫu">
      <div className="g-skel" style={{ height: 640 }} />
      <div className="g-skel" style={{ height: 240 }} />
    </div>
  );
}
