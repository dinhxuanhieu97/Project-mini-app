export default function Loading() {
  return (
    <div className="g-show" aria-busy="true" aria-label="Đang tải mẫu">
      <div className="g-skel" style={{ height: 720, borderRadius: 20 }} />
      <div className="g-show__info">
        <div className="g-skel" style={{ height: 44 }} />
        <div className="g-skel" style={{ height: 48, width: 240 }} />
        <div className="g-skel" style={{ height: 192, borderRadius: 16 }} />
      </div>
    </div>
  );
}
