import type { Locale } from '../content/i18n/locales';

type Heading = { title: string; mark: string; suffix: string };

export function BrushHeading({ text, locale }: { text: Heading; locale: Locale }) {
  const gap = locale === 'zh-CN' ? '' : ' ';
  return (
    <h2>
      {text.title && text.title + gap}
      <Brush>{text.mark}</Brush>
      {text.suffix && gap + text.suffix}
    </h2>
  );
}

export function Brush({ children }: { children: string }) {
  return (
    <span className="home-brush">
      {children}
      <svg viewBox="0 0 240 24" preserveAspectRatio="none" aria-hidden="true">
        <path d="M3 14Q55 1 157 3Q211 4 239 12L222 11L235 16Q135 8 14 23L18 20L1 21L9 17Z" />
        <path d="M10 10Q97 -4 192 3Q108 1 10 12ZM60 21Q162 8 237 19Q150 13 60 23Z" />
      </svg>
    </span>
  );
}
