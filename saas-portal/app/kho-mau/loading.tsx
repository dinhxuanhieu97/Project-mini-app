import { Heading } from './heading';

export default function Loading() {
  return (
    <>
      <Heading />
      <div className="g-grid" aria-busy="true" aria-label="Đang tải kho mẫu">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="g-skel" style={{ height: 520 }} />
        ))}
      </div>
    </>
  );
}
