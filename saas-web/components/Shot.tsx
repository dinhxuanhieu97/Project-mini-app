import { PhoneMockup } from '@saas/ui';
import { shotUrl } from '../content/shot-url';
import { solidHeaders, templates } from '../content/templates';
import type { Shot as ShotData } from '../content/pages';

export function Shot({ shot }: { shot: ShotData }) {
  if (shot.kind === 'phone') {
    return (
      <figure className="phone">
        <PhoneMockup maxWidth={320} status={solidHeaders.has(shot.name) ? { background: templates.find((t) => t.slug === shot.name)!.color, color: '#fff' } : undefined}>
          <img src={shotUrl(`phone-${shot.name}.webp`)} alt={shot.alt} width={343} height={695} />
        </PhoneMockup>
      </figure>
    );
  }
  return (
    <figure className="screen">
      <picture>
        <source media="(max-width: 560px)" srcSet={shotUrl(`${shot.name}-narrow.jpg`)} width={780} height={1200} />
        <img src={shotUrl(`${shot.name}-wide.jpg`)} alt={shot.alt} width={1280} height={800} />
      </picture>
    </figure>
  );
}
