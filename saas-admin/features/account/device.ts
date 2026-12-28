/** Đoán trình duyệt và hệ điều hành từ user agent, đủ để người dùng nhận ra máy của mình. Thứ tự quan trọng: tên riêng trước, Chrome và Safari sau. */
const BROWSERS: [RegExp, string][] = [
  [/\bZalo/i, 'Zalo'],
  [/\bEdg(e|A|iOS)?\//, 'Edge'],
  [/\bOPR\/|\bOpera/, 'Opera'],
  [/coc_coc_browser/i, 'Coc Coc'],
  [/SamsungBrowser/, 'Samsung Internet'],
  [/Firefox\/|FxiOS/, 'Firefox'],
  [/Chrome\/|CriOS/, 'Chrome'],
  [/Safari\//, 'Safari'],
];
const SYSTEMS: [RegExp, string, boolean][] = [
  [/iPhone|iPod/, 'iPhone', true],
  [/iPad/, 'iPad', true],
  [/Android/, 'Android', true],
  [/Windows/, 'Windows', false],
  [/Macintosh|Mac OS X/, 'macOS', false],
  [/CrOS/, 'ChromeOS', false],
  [/Linux/, 'Linux', false],
];
export function readDevice(ua: string | null) {
  const system = SYSTEMS.find(([test]) => test.test(ua ?? ''));
  return { browser: BROWSERS.find(([test]) => test.test(ua ?? ''))?.[1], os: system?.[1], phone: !!system?.[2] };
}
