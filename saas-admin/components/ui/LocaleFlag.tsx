import type { Locale } from '../../lib/i18n/locales';

/** Ngôi sao năm cánh, tâm ở gốc, bán kính 1. */
const STAR = 'M0-1 .22-.31H.95L.36.12.59.81 0 .38-.59.81-.36.12-.95-.31H-.22Z';
const star = (x: number, y: number, r: number, fill = '#ff0') => <path key={`${x}-${y}`} d={STAR} transform={`translate(${x} ${y}) scale(${r})`} fill={fill} />;

const FLAGS: Record<Locale, React.ReactNode> = {
  vi: (
    <>
      <path d="M0 0h30v20H0z" fill="#da251d" />
      {star(15, 10, 6)}
    </>
  ),
  en: (
    <>
      <path d="M0 0h30v20H0z" fill="#fff" />
      {/* 13 sọc: 7 sọc đỏ. */}
      {[0, 2, 4, 6, 8, 10, 12].map((i) => <path key={i} d={`M0 ${(i * 20) / 13}h30v${20 / 13}H0z`} fill="#b22234" />)}
      <path d={`M0 0h14v${140 / 13}H0z`} fill="#3c3b6e" />
      {/* Cỡ này không đủ chỗ cho 50 sao: vẽ lưới thưa hơn. */}
      {[2, 5.33, 8.66, 12].flatMap((x) => [2, 5.4, 8.8].map((y) => star(x, y, 1.1, '#fff')))}
    </>
  ),
  'zh-CN': (
    <>
      <path d="M0 0h30v20H0z" fill="#de2910" />
      {star(5, 5, 3)}
      {[[10, 2], [12, 4], [12, 7], [10, 9]].map(([x, y]) => star(x!, y!, 1))}
    </>
  ),
};

/** Lá cờ đi kèm tên hoặc mã ngôn ngữ. Chỉ để trang trí: chữ bên cạnh mới là nhãn. Không dùng emoji cờ vì Windows không vẽ. */
export function LocaleFlag({ locale }: { locale: Locale }) {
  return (
    <svg className="locale-flag shrink-0 rounded-[2px] ring-1 ring-line" viewBox="0 0 30 20" width={21} height={14} aria-hidden="true">
      {FLAGS[locale]}
    </svg>
  );
}
