import type { CSSProperties, ReactNode } from 'react';

/**
 * Khung trưng bày (S336): ảnh nền phía sau, điện thoại đứng giữa trên bệ.
 * `backdropUrl` tạm là ảnh banner của mẫu; khi mẫu có ảnh nền riêng (S320 Q4) thì truyền ảnh đó.
 */
export function ShowcaseStage({ backdropUrl, tone, children }: { backdropUrl?: string; tone?: { primary: string; background: string }; children: ReactNode }) {
  const vars = tone ? ({ '--show-tc': tone.primary, '--show-tb': tone.background } as CSSProperties) : undefined;
  return (
    <div className="showcase" style={vars}>
      {backdropUrl && <div className="showcase__bg" style={{ backgroundImage: `url(${JSON.stringify(backdropUrl)})` }} aria-hidden />}
      <div className="showcase__device">{children}</div>
      <div className="showcase__podium" aria-hidden />
    </div>
  );
}
