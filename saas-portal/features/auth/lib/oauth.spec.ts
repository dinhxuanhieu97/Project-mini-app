import { translator } from '../../../lib/i18n/messages';
import { errorText, landing, packFlow, readFlow, templateOf } from './oauth';

const t = translator('vi', 'auth');
const flow = 'a'.repeat(43);

describe('đăng nhập Google, Facebook ở Portal (S279)', () => {
  it('cookie lượt dở: đọc lại đúng loại, từ chối giá trị lạ', () => {
    expect(readFlow(packFlow('link', flow))).toEqual({ kind: 'link', flow });
    for (const v of [undefined, '', flow, `x.${flow}`, 'login.ngan']) expect(readFlow(v)).toBeNull();
  });

  it('trang mở tiếp luôn nằm trong Portal', () => {
    const ok = (body: Record<string, unknown>) => landing('login', { ok: true, body });
    expect(ok({ status: 'session', next: 'https://evil.test' })).toBe('/');
    expect(ok({ status: 'session', next: '/kho-mau/spa/tao' })).toBe('/kho-mau/spa/tao');
    expect(ok({ status: 'signup' })).toBe('/login/tiep-tuc');
    expect(landing('link', { ok: true, body: { status: 'linked', provider: 'google' } })).toBe('/account?noi=google');
  });

  it('lỗi quay về đúng trang, không chuyển chữ lạ vào địa chỉ', () => {
    expect(landing('login', { ok: false, body: { code: 'OAUTH_FAILED' } })).toBe('/login?loi=OAUTH_FAILED');
    expect(landing('link', { ok: false, body: { code: 'IDENTITY_TAKEN' } })).toBe('/account?loi=IDENTITY_TAKEN');
    expect(landing('login', { ok: false, body: { code: 'a&b=<script>' } })).toBe('/login?loi=UPSTREAM');
    expect(landing('login', null)).toBe('/login?loi=UPSTREAM');
  });

  it('câu báo lỗi: mã lạ ra câu chung', () => {
    expect(errorText('login', 'ACCOUNT_DISABLED', t)).toContain('bị khóa');
    expect(errorText('login', null, t)).toBeUndefined();
    expect(errorText('login', 'CANCELLED', t)).toBeUndefined();
    expect(errorText('login', 'constructor', t)).toMatch(/^Chưa đăng nhập được/);
    expect(errorText('link', 'CANCELLED', t)).toMatch(/^Bạn chưa nối/);
  });

  it('lấy mẫu đã chọn từ Kho mẫu', () => {
    expect(templateOf('/mau/nang-am/tao')).toBe('nang-am');
    expect(templateOf('/kho-mau/nang-am/tao')).toBe('nang-am');
    expect(templateOf('/mau')).toBeUndefined();
    expect(templateOf(null)).toBeUndefined();
  });
});
