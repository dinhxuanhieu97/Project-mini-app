import { homePath, type Locale } from '../content/i18n/locales';
import { site } from '../content/site';
import { BrandMark } from './Brand';

/**
 * Màn chờ khi mở trang chủ. Script chạy ngay khi trình duyệt đọc trang, không chờ React.
 * Hiện ít nhất 0,7 giây, tắt khi trang tải xong, tối đa 2,5 giây dù mạng chậm.
 * Giảm chuyển động, tắt JS hoặc chuyển từ trang con sang thì không hiện.
 */
export const homeLoadingScript = (locale: Locale) => `(function(){
if(location.pathname!==${JSON.stringify(homePath(locale))}||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
var r=document.documentElement,min=0,done=0;
function out(){if(r.dataset.loading!=='on')return;r.dataset.loading='out';setTimeout(function(){delete r.dataset.loading},450)}
function check(){if(min&&done)out()}
r.dataset.loading='on';
setTimeout(function(){min=1;check()},700);
setTimeout(out,2500);
addEventListener('load',function(){done=1;check()});
})()`;

export function HomeLoader({ label }: { label: string }) {
  return (
    <div className="home-loader" role="status" aria-label={label}>
      <span className="home-loader__mark" aria-hidden="true"><BrandMark /></span>
      <strong aria-hidden="true">{site.name}</strong>
      <i aria-hidden="true" />
    </div>
  );
}
