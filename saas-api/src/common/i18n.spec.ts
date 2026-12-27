import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import * as ts from 'typescript';
import { apiLocale, shapeOf, translate, translateBody } from './i18n';
import { SENTENCES } from './i18n-sentences';

const API = resolve(__dirname, '..');
const SCHEMA = resolve(__dirname, '../../../saas-shared/schema/src');

/** Không dịch có chủ đích (ADR-006): nội dung mẫu, văn bản pháp lý, nội dung thư, lỗi lúc khởi động. */
const SKIP_FILES = /\.(spec|expected)\.ts$|^db\/|^(config|config-check|legal|default-config)\.ts$|oauth-providers|sepay|reminders|common\/(i18n|mail-text)|^templates\/(?!.*(service|controller)\.ts$)/;
const CALLS = new Set(
  'ApiError badRequest notFound forbidden conflict tooManyRequests emailNotVerified invalidLink changed parentError parse fail bad issue super refine regex min max email enum literal date optionalText Error withDeadline'.split(' '),
);
const VIET = /[À-ỹđĐ]/;

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));

/** Mọi câu tiếng Việt trong lời gọi báo lỗi, trường `message`, và các hằng, hàm trả câu lỗi. */
function sentencesIn(root: string) {
  const out: { at: string; text: string }[] = [];
  for (const path of files(root)) {
    const name = relative(root, path);
    if (SKIP_FILES.test(name)) continue;
    const src = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const add = (node: ts.Node, text: string) => {
      if (VIET.test(text)) out.push({ at: `${name}:${src.getLineAndCharacterOfPosition(node.getStart()).line + 1}`, text });
    };
    const walk = (node: ts.Node, inError: boolean): void => {
      let on = inError;
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : node.expression.getText();
        on = CALLS.has(callee);
      } else if (ts.isPropertyAssignment(node)) on = ['message', 'error'].includes(node.name.getText());
      else if (ts.isVariableDeclaration(node)) on = /^(MISSING|NOT_MATCHED|STOCK_RANGE)$/.test(node.name.getText());
      else if (ts.isReturnStatement(node) && /mail-sender|zod-vi/.test(name)) on = true;
      if (on && ts.isStringLiteralLike(node)) add(node, node.text);
      if (on && ts.isTemplateExpression(node)) add(node, node.head.text + node.templateSpans.map((s) => `{}${s.literal.text}`).join(''));
      ts.forEachChild(node, (child) => walk(child, on));
    };
    walk(src, false);
  }
  return out;
}

/** Câu chỉ khách của Mini App gặp (luôn là tiếng Việt), webhook và lỗi trong nhật ký máy chủ: không ai đọc trong Portal. */
const NOT_IN_PORTAL = [
  /^orders\/(pricing|orders\.service)\.ts:\d+ (Bạn đặt quá|Chọn lại chi nhánh|Giỏ hàng|Thông tin đặt hàng|Cửa hàng (không|chưa)|Xem lại nơi|Đóng rồi mở|Giá vừa|Có sản phẩm|Trong Zalo chưa trả)/,
  /^payments\/gateways\.service\.ts:\d+ (Cửa hàng đang tạm ngưng nhận tiền|Đơn này không cần trả thêm|Đang tạo mã|Chưa tạo được mã trả tiền|\{\} không nhận số tiền của đơn này|Trong Zalo chưa trả)/,
  /^payments\/zalo-checkout(\.service)?\.ts:\d+ /,
  /^orders\/orders\.service\.ts:\d+ \{\} Tổng mới/,
  /^vouchers\/rule\.ts:\d+ (Không dùng được mã này|Bạn đã nhập sai mã|Mã \{\} \{\})/,
  /^stock\/stock\.ts:\d+ (\{\}\. \{\} rồi đặt lại|Chỉ còn \{\}|Hết hàng)/,
  /^bookings\/bookings\.service\.ts:\d+ (Bạn đặt quá nhiều lịch|Giờ này vừa hết chỗ|Cửa hàng chưa nhận|Thông tin đặt lịch)/,
  /^dossiers\/dossiers\.service\.ts:\d+ (Bạn đã tra quá|Không tìm thấy hồ sơ khớp|Kiểm tra lại mã biên nhận)/,
  /^feedback\/feedback\.service\.ts:\d+ (Bạn đã gửi|Đơn vị này|Chọn chủ đề trong|Chủ đề này không|Ảnh không còn dùng|Kiểm tra lại ảnh|Chưa cấp được)/,
  /^feedback\.ts:\d+ (Nhập nội dung phản ánh|Nội dung tối đa|Chỉ gửi tối đa|Danh sách ảnh|Họ tên tối đa|Nhập số điện thoại|Cần đồng ý)/,
  /^order\.ts:\d+ (Nhập họ tên người nhận|Nhập địa chỉ nhận hàng|Mỗi sản phẩm)/,
  /^content\/media\.service\.ts:\d+ Kho ảnh đã đầy/,
  /Webhook không hợp lệ|Dữ liệu giao dịch không hợp lệ/,
  /^(main|alerts\/secret-box|wallet\/wallet\.service)\.ts:\d+ (DATABASE_URL|Ảnh quá 3 MB|Bí mật lưu|PLATFORM_VAT_RATE)/,
  /Cấu hình khởi tạo không hợp lệ|Ghép mẫu \{\}|Mẫu \{\} sai cấu hình/,
];
/** Câu ghép có phần tùy lúc có lúc không; trong bảng là các câu đã ghép xong. */
const COMPOSED = new Set(['Tối thiểu {}{}', 'Tối đa {}{}', 'Gửi email thất bại{}.', ' (mã {})', 'Số lượng vừa thay đổi, hiện còn {}{}.']);

const holes = (s: string) => [...s.matchAll(/\{[#@]?(\w+)\}/g)].map((m) => m[1]!).sort();

describe('Bảng dịch câu lỗi', () => {
  it('mọi câu lỗi Admin và Portal có thể gặp đều có trong bảng', () => {
    const have = new Set(SENTENCES.map(([vi]) => shapeOf(vi)));
    const found = [...sentencesIn(API), ...sentencesIn(SCHEMA)];
    expect(found.length).toBeGreaterThan(300);
    const missing = found.filter((s) => !have.has(shapeOf(s.text)) && !COMPOSED.has(s.text)).map((s) => `${s.at} ${s.text}`);
    expect(missing.filter((line) => !NOT_IN_PORTAL.some((re) => re.test(line)))).toEqual([]);
  });

  it('không trùng câu, đủ hai bản dịch, cùng chỗ trống, không sót tiếng Việt', () => {
    expect(new Set(SENTENCES.map(([vi]) => vi)).size).toBe(SENTENCES.length);
    for (const [vi, en, zh] of SENTENCES) {
      expect([vi, holes(en), holes(zh)]).toEqual([vi, holes(vi), holes(vi)]);
      for (const text of [en, zh]) expect(text.replace(/“(Có|Không)”/g, '').replace(/\dđ/g, '')).not.toMatch(VIET);
    }
  });

  it.each([
    ['Tối đa 1.000.000.000', 'Must be at most 1,000,000,000'],
    ['Tối đa 120 ký tự', 'At most 120 characters'],
    ['Tối đa 10 email nhận', 'At most 10 recipient emails'],
    ['Tối đa 50 sản phẩm cho cửa hàng này', 'This shop’s limit is 50 products'],
    ['Xác minh email trước khi bật xác thực 2 lớp. Mở thư xác minh hoặc bấm "Gửi lại thư xác minh" ở đầu trang.', 'Verify your email before turning on two-step verification. Open the verification email or select “Send the email again” at the top of the page.'],
    ['Đơn đang ở trạng thái "Đã hủy", không chuyển được sang "Đang giao". Tải lại để xem trạng thái mới nhất.', 'This order is “Canceled” and can’t be changed to “Delivering”. Reload to see the latest status.'],
    ['Số lượng vừa thay đổi, hiện còn 3 (Size M). Kiểm tra lại số còn rồi lưu.', 'The stock has just changed, 3 left (Size M). Check the stock, then save.'],
    // Tên do cửa hàng đặt giữ nguyên, kể cả khi trùng một câu trong bảng.
    ['Có 2 danh mục tên “sản phẩm”.', 'There are 2 categories named “sản phẩm”.'],
    ['merchantId không hợp lệ', 'merchantId is not valid'],
    ['Câu chưa có trong bảng', 'Câu chưa có trong bảng'],
  ])('%s', (vi, en) => expect(translate(vi, 'en')).toBe(en));

  it('chỉ nhận đúng tên ngôn ngữ', () => {
    expect([apiLocale('en'), apiLocale('zh-CN')]).toEqual(['en', 'zh-CN']);
    for (const h of [undefined, 'vi', 'EN', 'fr', 'en,vi', ['en']]) expect(apiLocale(h)).toBeNull();
  });

  it('dịch lỗi, lỗi từng dòng và lỗi gửi thư; dữ liệu khác giữ nguyên', () => {
    expect(translateBody({ code: 'X', message: 'Nội dung không hợp lệ', issues: [{ path: ['a'], message: 'Chưa nhập' }] }, 400, 'zh-CN')).toEqual({ code: 'X', message: '内容无效', issues: [{ path: ['a'], message: '未填写' }] });
    expect(translateBody({ applied: false, errors: [{ line: 2, column: 'Giá bán', message: 'Thiếu giá bán.' }] }, 200, 'en')).toEqual({ applied: false, errors: [{ line: 2, column: 'Giá bán', message: 'The price is missing.' }] });
    expect(translateBody({ settings: { fromName: 'Mới', lastError: 'Gửi email thất bại (mã 550).' } }, 200, 'en')).toEqual({ settings: { fromName: 'Mới', lastError: 'The email couldn’t be sent (code 550).' } });
    const data = { items: [{ title: 'Mới', message: 'Chưa nhập' }], message: 'Chưa nhập' };
    expect(translateBody(data, 200, 'en')).toBe(data);
    expect(translateBody([1], 500, 'en')).toEqual([1]);
  });
});

it('dịch đủ các câu báo lỗi tiếng Việt của hàm nền tảng 050', () => {
  const dir = join(API, 'db/migrations');
  const sql = readFileSync(join(dir, readdirSync(dir).find((name) => name.startsWith('050_'))!), 'utf8');
  const messages = [...sql.matchAll(/RAISE EXCEPTION '([^']+)'/g)].map((m) => m[1]!).filter((s) => VIET.test(s));
  expect(messages.length).toBeGreaterThan(5);
  expect(messages.filter((text) => !SENTENCES.some(([vi]) => vi === text))).toEqual([]);
});
